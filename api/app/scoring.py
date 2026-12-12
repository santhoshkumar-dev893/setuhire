"""Scores one job against one profile: the 3-pillar match score.

Pure functions, no database: easy to test and to tune.

    total = 50 x Skills & Domain + 25 x CTC & Notice + 25 x Location & Experience

Each pillar is a fraction from 0 to 1. When a job doesn't state something
(most posts don't publish salary or notice period), that part scores
NEUTRAL (0.6) instead of 0, so missing data doesn't sink a good job.
The weights live in config (SCORE_WEIGHT_*), so we can tune them without
code changes.
"""

import re
from dataclasses import dataclass, field

NEUTRAL = 0.6

# Common ways of writing the same skill. Keys and values are "normalised"
# (lower case, no spaces, dots or dashes), see norm().
SKILL_ALIASES = {
    "js": "javascript",
    "ts": "typescript",
    "golang": "go",
    "k8s": "kubernetes",
    "postgres": "postgresql",
    "psql": "postgresql",
    "react": "reactjs",
    "node": "nodejs",
    "vue": "vuejs",
    "next": "nextjs",
    "aws": "amazonwebservices",
    "gcp": "googlecloud",
    "googlecloudplatform": "googlecloud",
    "ml": "machinelearning",
    "ai": "artificialintelligence",
    "nlp": "naturallanguageprocessing",
    "py": "python",
    "c#": "csharp",
    "dotnet": "net",
    "springboot": "spring",
}

# Requirement levels from the scraper's skills_detail, and how much each
# counts. A missing must-have hurts twice as much as a nice-to-have.
REQUIREMENT_WEIGHT = {"mandatory": 2.0, "preferred": 1.0, "optional": 0.5, "unspecified": 1.0}

# Words that don't say anything about the role ("Senior", "II", ...).
ROLE_STOPWORDS = {
    "senior",
    "sr",
    "junior",
    "jr",
    "lead",
    "staff",
    "principal",
    "associate",
    "i",
    "ii",
    "iii",
    "iv",
    "the",
    "and",
    "of",
    "for",
    "a",
    "an",
    "to",
    "in",
    "with",
    "&",
    "-",
    "/",
}


def norm(skill: str) -> str:
    """'React.js' -> 'reactjs', 'Node JS' -> 'nodejs', 'k8s' -> 'kubernetes'."""
    key = re.sub(r"[\s.\-_]+", "", skill.lower())
    return SKILL_ALIASES.get(key, key)


def _words(text: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9+#]+", text.lower()) if w not in ROLE_STOPWORDS}


@dataclass
class ProfileFacts:
    skills: list[str]
    target_roles: list[str]
    exp_years: float | None
    expected_ctc_lpa: float | None
    notice_days: int | None
    cities: list[str]
    work_modes: list[str]


@dataclass
class JobFacts:
    title: str
    skills: list[dict]  # [{name, requirement}], from skills_detail (or plain names)
    ctc_min_lpa: float | None
    ctc_max_lpa: float | None
    exp_min_years: float | None
    exp_max_years: float | None
    notice_period_days: int | None
    cities: list[str]
    work_mode: str | None
    # Title + description. Used to find the user's own skills when the
    # scraper's skill list missed them (no AI read, or a skill that isn't in
    # the skills dictionary yet).
    text: str = ""


@dataclass
class Pillar:
    score: float  # 0..1
    reason: str


@dataclass
class Match:
    total: int  # 0..100
    skills: Pillar
    ctc_notice: Pillar
    location_exp: Pillar
    matched_skills: list[str] = field(default_factory=list)
    missing_skills: list[str] = field(default_factory=list)


def _clamp(x: float) -> float:
    return max(0.0, min(1.0, x))


def _lpa(x: float) -> str:
    return f"₹{x:g} LPA"


def _yrs(x: float) -> str:
    return f"{x:g} yr" + ("" if x == 1 else "s")


# ---------------------------------------------------------------- pillar 1


def role_fit(title: str, target_roles: list[str]) -> float | None:
    """How well the job title matches the best of the user's target roles.
    None when the user gave no target roles."""
    if not target_roles:
        return None
    title_words = _words(title)
    best = 0.0
    for role in target_roles:
        role_words = _words(role)
        if not role_words:
            continue
        best = max(best, len(role_words & title_words) / len(role_words))
    return best


# Each extra point a post-without-a-skill-list earns per skill of yours it
# mentions, on top of NEUTRAL (4 mentions = full marks).
TEXT_MENTION_BONUS = 0.1


def _spellings(skill: str) -> set[str]:
    """Ways a skill can be written in a post: as typed, plus its aliases
    ('Kubernetes' -> 'kubernetes', 'k8s')."""
    key = norm(skill)
    out = {skill.lower().strip()}
    out.update(alias for alias, target in SKILL_ALIASES.items() if target == key)
    return {s for s in out if s}


def mentioned_in_text(skill: str, text: str) -> bool:
    """True when the job text names the skill as a whole word.

    Skills shorter than 3 letters ('Go', 'R', 'C') are skipped: as plain
    words they appear in too many unrelated sentences.
    """
    if not text:
        return False
    for spelling in _spellings(skill):
        if len(re.sub(r"[^a-z0-9]", "", spelling)) < 3 and not re.search(r"[+#]", spelling):
            continue
        # Let "react.js" also match "react js" / "reactjs" / "react-js".
        parts = [re.escape(x) for x in re.split(r"[\s.\-_]+", spelling) if x]
        pattern = r"(?<![a-z0-9])" + r"[\s.\-_]?".join(parts) + r"(?![a-z0-9+#])"
        if re.search(pattern, text):
            return True
    return False


def skills_pillar(p: ProfileFacts, j: JobFacts) -> tuple[Pillar, list[str], list[str]]:
    mine = {norm(s) for s in p.skills}
    matched: list[str] = []
    missing: list[str] = []
    have = total = 0.0
    seen: set[str] = set()
    for s in j.skills:
        key = norm(s["name"])
        if not key or key in seen:
            continue
        seen.add(key)
        w = REQUIREMENT_WEIGHT.get(s.get("requirement") or "unspecified", 1.0)
        total += w
        if key in mine:
            have += w
            matched.append(s["name"])
        else:
            missing.append(s["name"])

    # Skills of yours that the post names but the scraper's list missed.
    listed = total > 0
    text = j.text.lower()
    in_text = [s for s in dict.fromkeys(p.skills) if norm(s) not in seen and mentioned_in_text(s, text)]
    matched.extend(in_text)

    if listed:
        have += len(in_text)
        total += len(in_text)
        skill_score = have / total
    else:
        skill_score = min(1.0, NEUTRAL + TEXT_MENTION_BONUS * len(in_text))
    role = role_fit(j.title, p.target_roles)
    score = skill_score if role is None else 0.8 * skill_score + 0.2 * role

    if not listed and in_text:
        names = ", ".join(in_text[:3]) + ("…" if len(in_text) > 3 else "")
        reason = f"This post doesn't list its skills, but it mentions {len(in_text)} of yours: {names}."
    elif not listed:
        reason = "This post doesn't list specific skills, so we scored it as neutral."
    else:
        reason = f"You have {len(matched)} of the {len(matched) + len(missing)} skills this job asks for."
        must = [s["name"] for s in j.skills if s.get("requirement") == "mandatory" and norm(s["name"]) not in mine]
        if must:
            reason += f" Missing must-haves: {', '.join(must[:3])}."
    if role is not None and role >= 0.99:
        reason += " The title matches a role you're targeting."
    return Pillar(_clamp(score), reason), matched, missing


# ---------------------------------------------------------------- pillar 2


def ctc_fit(expected: float | None, lo: float | None, hi: float | None) -> tuple[float, str]:
    if expected is None or (lo is None and hi is None):
        return NEUTRAL, "The salary isn't listed."
    if hi is None:
        hi = lo * 1.25  # "₹20+ LPA": assume some room above the floor
    band = f"₹{lo:g}–{hi:g} LPA" if lo is not None else f"up to {_lpa(hi)}"
    if expected <= hi:
        return 1.0, f"Your {_lpa(expected)} expectation fits the {band} band."
    # 30% above the top of the band scores 0.
    over = (expected - hi) / hi
    return _clamp(1 - over / 0.3), f"Your {_lpa(expected)} expectation is above the {band} band."


def notice_fit(mine: int | None, job: int | None) -> tuple[float, str]:
    if mine is None or job is None:
        return NEUTRAL, ""
    if mine <= job:
        return 1.0, f"Your {mine}-day notice fits their {job}-day limit."
    # Each 60 days over their limit costs the whole notice score.
    return _clamp(1 - (mine - job) / 60), f"Your {mine}-day notice is longer than their {job}-day limit."


def ctc_notice_pillar(p: ProfileFacts, j: JobFacts) -> Pillar:
    c, c_reason = ctc_fit(p.expected_ctc_lpa, j.ctc_min_lpa, j.ctc_max_lpa)
    n, n_reason = notice_fit(p.notice_days, j.notice_period_days)
    return Pillar(_clamp(0.6 * c + 0.4 * n), " ".join(r for r in (c_reason, n_reason) if r))


# ---------------------------------------------------------------- pillar 3


def is_eligible(p: ProfileFacts, j: JobFacts) -> bool:
    """Hide jobs the user can't take: in another city and not remote.
    Jobs whose city we don't know stay in (scored neutral)."""
    if j.work_mode == "remote" or not j.cities:
        return True
    return bool(set(j.cities) & set(p.cities))


def location_fit(p: ProfileFacts, j: JobFacts) -> tuple[float, str]:
    if j.work_mode == "remote":
        if "remote" in p.work_modes:
            return 1.0, "It's remote, which you're open to."
        return 0.7, "It's remote; you picked office or hybrid work."
    shared = [c for c in j.cities if c in p.cities]
    if not shared:
        return NEUTRAL, "The exact location isn't clear."
    mode_ok = j.work_mode is None or j.work_mode in p.work_modes
    where = shared[0] + (f" ({j.work_mode})" if j.work_mode else "")
    if mode_ok:
        return 1.0, f"{where} is one of your cities."
    return 0.6, f"{where} is one of your cities, but you didn't pick {j.work_mode} work."


def experience_fit(years: float | None, lo: float | None, hi: float | None) -> tuple[float, str]:
    if years is None or (lo is None and hi is None):
        return NEUTRAL, ""
    rng = (
        f"{lo:g}–{hi:g} yr range"
        if lo is not None and hi is not None
        else (f"{lo:g}+ yrs asked" if lo is not None else f"up to {hi:g} yrs asked")
    )
    if lo is not None and years < lo:
        # 3 years short scores 0.
        return _clamp(1 - (lo - years) / 3), f"Your {_yrs(years)} is below the {rng}."
    if hi is not None and years > hi:
        # Over-qualified costs less, and never below 0.3.
        return max(0.3, 1 - (years - hi) / 6), f"Your {_yrs(years)} is above the {rng}."
    return 1.0, f"Your {_yrs(years)} sits inside the {rng}."


def location_exp_pillar(p: ProfileFacts, j: JobFacts) -> Pillar:
    loc, loc_reason = location_fit(p, j)
    exp, exp_reason = experience_fit(p.exp_years, j.exp_min_years, j.exp_max_years)
    return Pillar(_clamp(0.5 * loc + 0.5 * exp), " ".join(r for r in (loc_reason, exp_reason) if r))


# ---------------------------------------------------------------- total


def score(p: ProfileFacts, j: JobFacts, weights: tuple[float, float, float] = (50, 25, 25)) -> Match:
    s, matched, missing = skills_pillar(p, j)
    c = ctc_notice_pillar(p, j)
    loc = location_exp_pillar(p, j)
    w_s, w_c, w_l = weights
    total = (w_s * s.score + w_c * c.score + w_l * loc.score) / (w_s + w_c + w_l) * 100
    return Match(round(total), s, c, loc, matched, missing)
