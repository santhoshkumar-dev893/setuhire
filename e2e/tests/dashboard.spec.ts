import { API_URL } from "./env";
import { appAlert, createUser, expect, NO_MATCH, saveProfile, signInWithForm, test, tokenFor, uniqueEmail } from "./fixtures";
import type { Page } from "@playwright/test";

// Expected numbers for the Priya persona come from db/seed.sql.
const PRIYA_MATCHES = 56;
const OPEN_JOBS = 58;

const list = (page: Page) => page.getByRole("region", { name: "Matched jobs list" });
const cards = (page: Page) => list(page).locator("button[aria-pressed]");
const preview = (page: Page) => page.getByRole("complementary", { name: "Selected job match breakdown" });
const search = (page: Page) => page.getByPlaceholder("Search role, company, or city...");
const only80 = (page: Page) => page.getByRole("button", { name: "80%+ Match Only" });

test.describe("Matched Jobs", () => {
  test("shows the count and the jobs ranked by score", async ({ priyaPage: { page } }) => {
    await expect(page.getByRole("heading", { name: "Matched Jobs Across India" })).toBeVisible();
    await expect(page.getByText(`${PRIYA_MATCHES} matched roles`)).toBeVisible();
    await expect(cards(page)).toHaveCount(50);

    const titles = await list(page).locator("button[aria-pressed] h2").allTextContents();
    expect(titles.slice(0, 3)).toEqual(["Senior Backend Engineer", "Backend Engineer", "Backend Engineer (Remote)"]);
    await expect(cards(page).first()).toContainText("100%");
    await expect(cards(page).first()).toContainText("Strong Fit");
    await expect(cards(page).nth(2)).toContainText("79%");

    // Scores never go up as you move down the list.
    const scores = (await list(page).locator("button[aria-pressed]").allTextContents()).map((t) => Number(/(\d+)%/.exec(t)?.[1]));
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
  });

  test("jobs that shouldn't match never show", async ({ priyaPage: { page } }) => {
    await expect(cards(page)).toHaveCount(50);
    await page.getByRole("button", { name: /Show more/ }).click();
    await expect(cards(page)).toHaveCount(PRIYA_MATCHES);
    const text = await list(page).innerText();
    for (const hidden of ["Deccan Systems", "Old Corp", "Data Entry Operator"]) expect(text).not.toContain(hidden);
    // e2e-job-006 is a duplicate of Acme's job: Acme shows once.
    await expect(list(page).getByText("Acme Fintech", { exact: false })).toHaveCount(1);
  });

  test("Show more loads the rest, then disappears", async ({ priyaPage: { page } }) => {
    const more = page.getByRole("button", { name: `Show more (${PRIYA_MATCHES - 50} left)` });
    await expect(more).toBeVisible();
    await more.click();
    await expect(cards(page)).toHaveCount(PRIYA_MATCHES);
    await expect(page.getByRole("button", { name: /Show more/ })).toHaveCount(0);
    await expect(cards(page).last()).toContainText("Python Developer");
  });

  test("the side panel shows the selected job's breakdown", async ({ priyaPage: { page } }) => {
    const panel = preview(page);
    await expect(panel.getByRole("heading", { name: "Senior Backend Engineer" })).toBeVisible();
    await expect(cards(page).first()).toHaveAttribute("aria-pressed", "true");
    for (const meter of ["Skills & Domain", "CTC & Notice", "Location & Experience"]) {
      await expect(panel.getByRole("meter", { name: meter })).toBeVisible();
    }

    await list(page).getByRole("button", { name: /Nimbus Cloud/ }).click();
    await expect(panel.getByRole("heading", { name: "Backend Engineer (Remote)" })).toBeVisible();
    await expect(panel.getByLabel("79% match")).toBeVisible();
    await expect(list(page).getByRole("button", { name: /Nimbus Cloud/ })).toHaveAttribute("aria-pressed", "true");

    const apply = panel.getByRole("link", { name: /Apply on Nimbus Cloud/ });
    await expect(apply).toHaveAttribute("target", "_blank");
    await expect(apply).toHaveAttribute("rel", /noopener/);

    await panel.getByRole("link", { name: "View Full Details" }).click();
    await expect(page).toHaveURL(/\/jobs\/e2e-job-003$/);
  });

  test("search narrows the list by company, title or city", async ({ priyaPage: { page } }) => {
    await search(page).fill("Acme");
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page).first()).toContainText("Senior Backend Engineer");
    await expect(page.getByText("1 matched role ")).toBeVisible();

    await search(page).fill("python developer");
    await expect(cards(page)).toHaveCount(1);
    await expect(cards(page).first()).toContainText("Zenith Labs");

    await search(page).fill("Platform Engineer");
    await expect(page.getByRole("button", { name: "Show more (2 left)" })).toBeVisible();
  });

  test("a search with no results offers Clear Filters, which resets everything", async ({ priyaPage: { page } }) => {
    await only80(page).click();
    await search(page).fill("Pune");
    await expect(page.getByRole("heading", { name: "No jobs match these filters" })).toBeVisible();
    await page.getByRole("button", { name: "Clear Filters" }).click();
    await expect(search(page)).toHaveValue("");
    await expect(only80(page)).toHaveAttribute("aria-pressed", "false");
    await expect(cards(page)).toHaveCount(50);
  });

  test("search treats % and _ as plain characters", async ({ priyaPage: { page } }) => {
    for (const q of ["%", "_", "100%"]) {
      await search(page).fill(q);
      await expect(page.getByRole("heading", { name: "No jobs match these filters" })).toBeVisible();
    }
  });

  test("80%+ Match Only shows the strong fits and turns off again", async ({ priyaPage: { page } }) => {
    await only80(page).click();
    await expect(only80(page)).toHaveAttribute("aria-pressed", "true");
    await expect(cards(page)).toHaveCount(2);
    await expect(page.getByText("2 matched roles")).toBeVisible();
    await only80(page).click();
    await expect(cards(page)).toHaveCount(50);
  });

  test("shows when the feed was last updated", async ({ priyaPage: { page } }) => {
    await expect(page.getByText(/Updated (today|\d{1,2} \w{3}), \d{1,2}:\d{2}\s[AP]M/)).toBeVisible();
    await expect(page.getByText("Today's job refresh is running late.")).toHaveCount(0);
  });

  test("warns when the morning refresh is late", async ({ page, request, ip }) => {
    const email = uniqueEmail("stale");
    await createUser(request, email);
    await saveProfile(request, await tokenFor(request, email), NO_MATCH, ip);
    // Pretend the API says the feed is stale (the real check is in api.spec.ts).
    await page.route(`${API_URL}/jobs?*`, async (route) => {
      const res = await route.fetch();
      const body = await res.json();
      await route.fulfill({ response: res, json: { ...body, stale: true, updated_at: new Date(Date.now() - 3 * 86400000).toISOString() } });
    });
    await signInWithForm(page, email);
    await expect(page.getByRole("status").filter({ hasText: "Today's job refresh is running late." })).toBeVisible();
  });

  test("a profile nothing fits gets the no-matches screen", async ({ page, request, ip }) => {
    const email = uniqueEmail("nomatch");
    await createUser(request, email);
    await saveProfile(request, await tokenFor(request, email), NO_MATCH, ip);
    await signInWithForm(page, email);
    await expect(page.getByRole("heading", { name: "No strong matches yet" })).toBeVisible();
    await expect(page.getByText(`We scored ${OPEN_JOBS} open jobs against your profile and none reached 50%.`)).toBeVisible();
    await expect(page.getByText("Your daily email digest will tell you when new 80%+ matches land.")).toBeVisible();
    await page.getByRole("link", { name: "Edit Profile" }).click();
    await expect(page).toHaveURL(/\/onboarding$/);
  });

  test("says so when the API can't be reached", async ({ page, request }) => {
    const email = uniqueEmail("apidown");
    await createUser(request, email);
    await page.route(`${API_URL}/**`, (route) => route.abort("connectionrefused"));
    await signInWithForm(page, email);
    await page.goto("/dashboard");
    await expect(page.getByText("Couldn't load your matches. Check that the API is running, then refresh.")).toBeVisible();
    await expect(appAlert(page).filter({ hasText: "Couldn't reach the SetuHire API" })).toBeVisible();
  });

  test("the side panel shows the user's name and notice/CTC summary", async ({ priyaPage: { page } }) => {
    await expect(page.getByText("Priya Raman")).toBeVisible();
    await expect(page.getByText("30d Notice • ₹20+ LPA")).toBeVisible();
    await expect(page.getByRole("link", { name: "Matched Jobs", exact: true })).toHaveAttribute("aria-current", "page");
  });
});
