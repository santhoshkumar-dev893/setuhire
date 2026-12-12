import { API_URL } from "./env";
import { createUser, expect, PASSWORD, PRIYA, saveProfile, signInWithForm, test, tokenFor, uniqueEmail } from "./fixtures";
import type { Page } from "@playwright/test";

const skillsBox = (page: Page) => page.getByLabel("Your skills");
const rolesBox = (page: Page) => page.getByLabel("Target job titles (up to 5)");
const continueBtn = (page: Page) => page.getByRole("button", { name: /Continue to CTC & Notice/ });
const saveBtn = (page: Page) => page.getByRole("button", { name: /See My Matched Jobs/ });

async function newUserOnOnboarding(page: Page, request: Parameters<typeof createUser>[0], tag: string, meta?: Record<string, unknown>) {
  const email = uniqueEmail(tag);
  await createUser(request, email, meta);
  await signInWithForm(page, email);
  await expect(page).toHaveURL(/\/onboarding$/);
  await expect(page.getByRole("heading", { name: "Your skills & target roles" })).toBeVisible();
  return email;
}

async function fetchMe(request: Parameters<typeof createUser>[0], email: string, ip: string) {
  const token = await tokenFor(request, email);
  const res = await request.get(`${API_URL}/me`, { headers: { Authorization: `Bearer ${token}`, "X-Forwarded-For": ip } });
  expect(res.status()).toBe(200);
  return res.json();
}

test.describe("Onboarding", () => {
  test("a new user fills both steps and lands on their matches", async ({ page, request, ip }) => {
    const email = await newUserOnOnboarding(page, request, "onboard", { full_name: "Priya Raman" });
    await expect(page.getByLabel("Full name")).toHaveValue("Priya Raman");

    // Defaults: Bengaluru, Hybrid and Onsite are on.
    await expect(page.getByRole("button", { name: "Bengaluru" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Hybrid" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Onsite" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Remote" })).toHaveAttribute("aria-pressed", "false");

    // Skills: one picked from suggestions, the rest typed.
    await skillsBox(page).fill("pyth");
    const suggestions = page.getByLabel("Suggestions");
    await expect(suggestions.getByRole("button", { name: "Python" })).toBeVisible();
    await expect(suggestions.getByRole("button", { name: "Pythonish" })).toHaveCount(0); // rejected skill
    await suggestions.getByRole("button", { name: "Python" }).click();
    for (const s of ["FastAPI", "PostgreSQL", "Docker"]) {
      await skillsBox(page).fill(s);
      await skillsBox(page).press("Enter");
    }
    for (const s of PRIYA.skills) await expect(page.getByRole("button", { name: `Remove ${s}` })).toBeVisible();

    await rolesBox(page).fill("Backend Engineer");
    await rolesBox(page).press("Enter");
    await page.getByLabel("Total years of experience").fill("4");
    await continueBtn(page).click();

    await expect(page.getByRole("heading", { name: /Set your ₹ LPA & notice period/ })).toBeVisible();
    await page.getByLabel("Current CTC (₹ LPA, optional)").fill("16");
    await page.getByLabel("Minimum expected CTC (₹ LPA)").fill("20");
    await page.getByRole("button", { name: "30 Days" }).click();
    await expect(page.getByRole("button", { name: "30 Days" })).toHaveAttribute("aria-pressed", "true");
    await saveBtn(page).click();

    await expect(page).toHaveURL(/\/dashboard$/);
    const me = await fetchMe(request, email, ip);
    expect(me.profile).toMatchObject({
      full_name: "Priya Raman",
      skills: PRIYA.skills,
      target_roles: ["Backend Engineer"],
      exp_years: 4,
      current_ctc_lpa: 16,
      expected_ctc_lpa: 20,
      notice_days: 30,
      cities: ["Bengaluru"],
      work_modes: ["hybrid", "onsite"],
    });
  });

  test("step 1 lists every missing field at once", async ({ page, request }) => {
    await newUserOnOnboarding(page, request, "step1-empty");
    await page.getByRole("button", { name: "Bengaluru" }).click();
    await page.getByRole("button", { name: "Hybrid" }).click();
    await page.getByRole("button", { name: "Onsite" }).click();
    await continueBtn(page).click();

    const alert = page.getByRole("alert");
    for (const msg of [
      "Add at least one skill.",
      "Enter your years of experience (0–50).",
      "Pick at least one city.",
      "Pick at least one work mode.",
    ]) {
      await expect(alert).toContainText(msg);
    }
    await expect(page.getByRole("heading", { name: "Your skills & target roles" })).toBeVisible();
  });

  for (const bad of ["-1", "51", "four", "  "]) {
    test(`years of experience "${bad}" is refused`, async ({ page, request }) => {
      await newUserOnOnboarding(page, request, "exp");
      await skillsBox(page).fill("Go");
      await skillsBox(page).press("Enter");
      await page.getByLabel("Total years of experience").fill(bad);
      await continueBtn(page).click();
      await expect(page.getByRole("alert")).toHaveText("Enter your years of experience (0–50).");
    });
  }

  test("step 2 checks CTC and notice, and Back keeps what was typed", async ({ page, request }) => {
    await newUserOnOnboarding(page, request, "step2");
    await skillsBox(page).fill("Go");
    await skillsBox(page).press("Enter");
    await page.getByLabel("Total years of experience").fill("2.5");
    await continueBtn(page).click();

    await page.getByLabel("Current CTC (₹ LPA, optional)").fill("abc");
    await saveBtn(page).click();
    const alert = page.getByRole("alert");
    await expect(alert).toContainText("Current CTC should be a number in ₹ LPA, like 18.5.");
    await expect(alert).toContainText("Enter your minimum expected CTC in ₹ LPA, like 24.");
    await expect(alert).toContainText("Choose your notice period.");
    await expect(page).toHaveURL(/\/onboarding$/);

    await page.getByRole("button", { name: "Back" }).click();
    await expect(page.getByRole("button", { name: "Remove Go" })).toBeVisible();
    await expect(page.getByLabel("Total years of experience")).toHaveValue("2.5");
  });

  test("chips: duplicates ignored, comma adds, Backspace removes, Remove button works", async ({ page, request }) => {
    await newUserOnOnboarding(page, request, "chips");
    const box = skillsBox(page);
    await box.fill("React");
    await box.press("Enter");
    await box.fill("react");
    await box.press("Enter");
    await expect(page.getByRole("button", { name: /^Remove react$/i })).toHaveCount(1);

    await box.pressSequentially("Docker,");
    await expect(page.getByRole("button", { name: "Remove Docker" })).toBeVisible();

    await box.press("Backspace");
    await expect(page.getByRole("button", { name: "Remove Docker" })).toHaveCount(0);

    await page.getByRole("button", { name: "Remove React" }).click();
    await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(0);
  });

  test("target titles stop at 5", async ({ page, request }) => {
    await newUserOnOnboarding(page, request, "five");
    const box = rolesBox(page);
    for (const r of ["A Engineer", "B Engineer", "C Engineer", "D Engineer", "E Engineer"]) {
      await box.fill(r);
      await box.press("Enter");
    }
    await expect(box).toBeDisabled();
    await expect(box).toHaveAttribute("placeholder", "Up to 5");
  });

  test("an onboarded user sees 'Update your profile' with saved values and can change them", async ({ priyaPage: { page, email }, request, ip }) => {
    await page.getByRole("link", { name: "Profile", exact: true }).click();
    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(page.getByRole("heading", { name: "Update your profile" })).toBeVisible();
    for (const s of PRIYA.skills) await expect(page.getByRole("button", { name: `Remove ${s}` })).toBeVisible();
    await expect(page.getByLabel("Total years of experience")).toHaveValue("4");

    await page.getByRole("button", { name: "Remote" }).click();
    await continueBtn(page).click();
    await expect(page.getByLabel("Minimum expected CTC (₹ LPA)")).toHaveValue("20");
    await expect(page.getByRole("button", { name: "30 Days" })).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Immediate" }).click();
    await saveBtn(page).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    const me = await fetchMe(request, email, ip);
    expect(me.profile.work_modes).toEqual(["hybrid", "onsite", "remote"]);
    expect(me.profile.notice_days).toBe(0);
  });

  test("the form says so when the API is down, and keeps the user on the page", async ({ page, request }) => {
    await newUserOnOnboarding(page, request, "apidown");
    await skillsBox(page).fill("Go");
    await skillsBox(page).press("Enter");
    await page.getByLabel("Total years of experience").fill("3");
    await continueBtn(page).click();
    await page.getByLabel("Minimum expected CTC (₹ LPA)").fill("12");
    await page.getByRole("button", { name: "60 Days" }).click();

    await page.route(`${API_URL}/me/profile`, (route) => route.abort("connectionrefused"));
    await saveBtn(page).click();
    await expect(page.getByRole("alert")).toHaveText("Couldn't save your profile. Is the API running? Please try again.");
    await expect(page).toHaveURL(/\/onboarding$/);
  });

  test("the form explains a 429 from the API", async ({ page, request }) => {
    await newUserOnOnboarding(page, request, "toomany");
    await skillsBox(page).fill("Go");
    await skillsBox(page).press("Enter");
    await page.getByLabel("Total years of experience").fill("3");
    await continueBtn(page).click();
    await page.getByLabel("Minimum expected CTC (₹ LPA)").fill("12");
    await page.getByRole("button", { name: "60 Days" }).click();

    await page.route(`${API_URL}/me/profile`, (route) =>
      route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ detail: "Rate limit exceeded" }) }),
    );
    await saveBtn(page).click();
    await expect(page.getByRole("alert")).toHaveText("Too many saves in a minute. Please wait a moment and try again.");
  });

  test("a user without a profile who opens the dashboard is sent to onboarding", async ({ page, request }) => {
    const email = uniqueEmail("noprof-dash");
    await createUser(request, email);
    await signInWithForm(page, email, PASSWORD);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/onboarding$/);
  });

  test("saved profile survives a page reload", async ({ page, request, ip }) => {
    const email = uniqueEmail("reload");
    await createUser(request, email);
    await saveProfile(request, await tokenFor(request, email), { ...PRIYA, skills: ["Go", "Kubernetes"] }, ip);
    await signInWithForm(page, email);
    await page.goto("/onboarding");
    await page.reload();
    await expect(page.getByRole("button", { name: "Remove Kubernetes" })).toBeVisible();
  });
});
