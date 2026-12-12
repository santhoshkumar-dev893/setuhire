"""Rules of the match score. No database needed."""

import pytest

from app.scoring import NEUTRAL, JobFacts, ProfileFacts, ctc_fit, experience_fit, is_eligible, norm, notice_fit, score


def profile(**kw) -> ProfileFacts:
    base = dict(
        skills=["Python", "FastAPI", "PostgreSQL", "AWS"],
        target_roles=["Backend Engineer"],
        exp_years=5,
        expected_ctc_lpa=30,
        notice_days=30,
        cities=["Bengaluru"],
        work_modes=["hybrid", "remote"],
    )
    return ProfileFacts(**{**base, **kw})


def job(**kw) -> JobFacts:
    base = dict(
        title="Senior Backend Engineer",
        skills=[
            {"name": "Python", "requirement": "mandatory"},
            {"name": "Postgres", "requirement": "mandatory"},
            {"name": "Kubernetes", "requirement": "preferred"},
        ],
        ctc_min_lpa=25,
        ctc_max_lpa=35,
        exp_min_years=4,
        exp_max_years=7,
        notice_period_days=30,
        cities=["Bengaluru"],
        work_mode="hybrid",
    )
    return JobFacts(**{**base, **kw})


def test_skill_names_are_normalised():
    assert norm("React.js") == norm("react") == norm("ReactJS")
    assert norm("Node JS") == norm("node")
    assert norm("Postgres") == norm("PostgreSQL")
    assert norm("k8s") == norm("Kubernetes")


def test_strong_match_scores_high():
    m = score(profile(), job())
    # Skills: 4 of 5 weighted points (missing the "preferred" Kubernetes) = 0.8,
    # role matches fully: 0.8*0.8 + 0.2*1 = 0.84. Other pillars are perfect.
    assert m.skills.score == pytest.approx(0.84)
    assert m.ctc_notice.score == 1
    assert m.location_exp.score == 1
    assert m.total == 92
    assert m.matched_skills == ["Python", "Postgres"]
    assert m.missing_skills == ["Kubernetes"]


def test_missing_must_have_costs_more_than_nice_to_have():
    must = score(profile(skills=["Python", "Kubernetes"]), job())  # missing Postgres (mandatory)
    nice = score(profile(skills=["Python", "Postgres"]), job())  # missing Kubernetes (preferred)
    assert must.skills.score < nice.skills.score
    assert "Missing must-haves: Postgres" in must.skills.reason


def test_missing_job_data_scores_neutral_not_zero():
    m = score(
        profile(target_roles=[]),
        job(
            skills=[],
            ctc_min_lpa=None,
            ctc_max_lpa=None,
            exp_min_years=None,
            exp_max_years=None,
            notice_period_days=None,
            cities=[],
            work_mode=None,
        ),
    )
    assert m.skills.score == NEUTRAL
    assert m.ctc_notice.score == pytest.approx(NEUTRAL)
    assert m.location_exp.score == pytest.approx(NEUTRAL)
    assert m.total == 60


def test_ctc_fit():
    assert ctc_fit(30, 25, 35)[0] == 1
    assert ctc_fit(20, 25, 35)[0] == 1  # asking less than the band is fine
    assert ctc_fit(42, 25, 35)[0] == pytest.approx(1 - (7 / 35) / 0.3)
    assert ctc_fit(50, 25, 35)[0] == 0  # far above the band
    assert ctc_fit(24, 20, None)[0] == 1  # "20+ LPA" allows up to 25
    assert ctc_fit(30, None, None)[0] == NEUTRAL


def test_notice_fit():
    assert notice_fit(30, 30)[0] == 1
    assert notice_fit(0, 30)[0] == 1
    assert notice_fit(90, 30)[0] == 0
    assert notice_fit(60, 30)[0] == pytest.approx(0.5)
    assert notice_fit(60, None)[0] == NEUTRAL


def test_experience_fit():
    assert experience_fit(5, 4, 7)[0] == 1
    assert experience_fit(3, 4, 7)[0] == pytest.approx(2 / 3)
    assert experience_fit(0, 4, 7)[0] == 0
    assert experience_fit(13, 4, 7)[0] == pytest.approx(0.3)  # over-qualified floor
    assert experience_fit(5, 6, None)[0] == pytest.approx(2 / 3)
    assert experience_fit(5, None, None)[0] == NEUTRAL


def test_location_rules():
    p = profile()
    assert is_eligible(p, job(cities=["Pune"], work_mode="onsite")) is False
    assert is_eligible(p, job(cities=["Pune"], work_mode="remote")) is True
    assert is_eligible(p, job(cities=[], work_mode=None)) is True

    onsite = score(profile(work_modes=["hybrid"]), job(work_mode="onsite"))
    assert "didn't pick onsite" in onsite.location_exp.reason
    assert onsite.location_exp.score < 1


def test_role_title_bonus():
    match = score(profile(), job(title="Backend Engineer II"))
    other = score(profile(), job(title="Data Scientist"))
    assert match.skills.score > other.skills.score
    assert "matches a role you're targeting" in match.skills.reason


def test_weights_change_the_total():
    p, j = profile(), job(ctc_min_lpa=10, ctc_max_lpa=12)  # CTC way off
    assert score(p, j, (80, 10, 10)).total > score(p, j, (50, 25, 25)).total


# ------------------------------------------------ skills found in the job text


def test_mentioned_in_text_matches_whole_words_and_aliases():
    from app.scoring import mentioned_in_text

    text = "we use tally erp and react.js daily; k8s on aws. node-js too."
    assert mentioned_in_text("Tally", text)
    assert mentioned_in_text("React.js", text)
    assert mentioned_in_text("ReactJS", "built with react js")
    assert mentioned_in_text("Kubernetes", text)  # via the k8s alias
    assert not mentioned_in_text("Java", "javascript developer")  # not part of a word
    assert not mentioned_in_text("Go", "go-to person for sales")  # too short to trust
    assert mentioned_in_text("C++", "strong c++ skills")


def test_post_without_skill_list_scores_skills_it_mentions():
    p = profile(skills=["Tally", "GST", "MS Excel"], target_roles=[])
    bare = score(p, job(skills=[], text="Accounts executive. Tally, GST filing and MS Excel."))
    nothing = score(p, job(skills=[], text="Accounts executive."))
    assert nothing.skills.score == pytest.approx(NEUTRAL)
    assert bare.skills.score == pytest.approx(NEUTRAL + 0.3)
    assert bare.matched_skills == ["Tally", "GST", "MS Excel"]
    assert "mentions 3 of yours" in bare.skills.reason


def test_text_mentions_add_to_a_partial_skill_list():
    p = profile(skills=["Python", "Terraform"], target_roles=[])
    listed_only = score(
        p, job(skills=[{"name": "Python", "requirement": "mandatory"}, {"name": "Go", "requirement": "mandatory"}])
    )
    with_text = score(
        p,
        job(
            skills=[{"name": "Python", "requirement": "mandatory"}, {"name": "Go", "requirement": "mandatory"}],
            text="Python, Go and Terraform for infra.",
        ),
    )
    assert with_text.skills.score > listed_only.skills.score
    assert "Terraform" in with_text.matched_skills
    # A skill already on the list isn't counted twice.
    assert with_text.matched_skills.count("Python") == 1
