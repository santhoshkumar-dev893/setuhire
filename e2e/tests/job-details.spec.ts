import { expect, test } from "./fixtures";

test.describe("Job details", () => {
  test("shows the whole job with its score breakdown and skills", async ({ priyaPage: { page } }) => {
    await page.goto("/jobs/e2e-job-001");
    await expect(page.getByRole("heading", { level: 1, name: "Senior Backend Engineer" })).toBeVisible();
    await expect(page.getByText("Via Greenhouse")).toBeVisible();
    await expect(page.getByText(/^Acme Fintech • Bengaluru, Karnataka • Posted 1 day ago$/)).toBeVisible();
    await expect(page.getByLabel("100% match")).toBeVisible();
    for (const fact of ["₹18–28 LPA", "3–6 yrs exp", "Notice up to 60 days", "Full-time"]) {
      await expect(page.getByText(fact, { exact: true })).toBeVisible();
    }

    await expect(page.getByRole("heading", { name: "About the role" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "About Acme" })).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: "Design APIs in FastAPI" })).toBeVisible();

    await expect(page.getByRole("heading", { name: "Match Score Breakdown" })).toBeVisible();
    for (const meter of ["Skills & Domain", "CTC & Notice", "Location & Experience"]) {
      await expect(page.getByRole("meter", { name: meter })).toHaveAttribute("aria-valuenow", "100");
    }

    await expect(page.getByRole("heading", { name: "Skills this job asks for" })).toBeVisible();
    for (const s of ["Python", "FastAPI", "PostgreSQL", "Docker"]) await expect(page.getByText(`✓ ${s}`)).toBeVisible();
    await expect(page.getByText("Grey skills aren't in your profile.")).toHaveCount(0);
  });

  test("apply links open the company page in a new tab, safely", async ({ priyaPage: { page } }) => {
    await page.goto("/jobs/e2e-job-001");
    const apply = page.getByRole("link", { name: "Apply on Acme Fintech" });
    await expect(apply.first()).toBeVisible();
    for (const link of await apply.all()) {
      await expect(link).toHaveAttribute("href", "https://example.com/jobs/acme-backend");
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", /noopener/);
    }
  });

  test("missing skills are greyed out with a link to add them", async ({ priyaPage: { page } }) => {
    await page.goto("/jobs/e2e-job-003");
    await expect(page.getByText("✓ Python")).toBeVisible();
    await expect(page.getByText("Kubernetes", { exact: true })).toBeVisible();
    await expect(page.getByText("Grey skills aren't in your profile.")).toBeVisible();
    await page.getByRole("link", { name: "add them" }).click();
    await expect(page).toHaveURL(/\/onboarding$/);
  });

  test("raw HTML in a job post is not run or shown; Markdown still works", async ({ priyaPage: { page } }) => {
    const dialogs: string[] = [];
    page.on("dialog", (d) => {
      dialogs.push(d.message());
      void d.dismiss();
    });
    await page.goto("/jobs/e2e-job-008");
    const about = page.locator(".job-description");
    await expect(about).toBeVisible();

    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
    await expect(about.locator("script, img")).toHaveCount(0);
    expect(dialogs).toEqual([]);

    await expect(about.locator("strong")).toHaveText("Bold text");
    const guide = about.getByRole("link", { name: "apply guide" });
    await expect(guide).toHaveAttribute("href", "https://example.com/guide");
    await expect(guide).toHaveAttribute("target", "_blank");
    await expect(guide).toHaveAttribute("rel", "noopener noreferrer nofollow");
  });

  test("a job with no description says where to read it", async ({ priyaPage: { page } }) => {
    await page.goto("/jobs/e2e-job-002");
    await expect(page.getByText("The post has no description here. Open it on Zenith Labs for the full details.")).toBeVisible();
  });

  test("a closed job still opens (for saved or shared links)", async ({ priyaPage: { page } }) => {
    await page.goto("/jobs/e2e-job-005");
    await expect(page.getByRole("heading", { level: 1, name: "Backend Engineer (Closed)" })).toBeVisible();
    await expect(page.getByText(/^Old Corp • Bengaluru/)).toBeVisible();
  });

  test("an unknown job id says it's gone and links back", async ({ priyaPage: { page } }) => {
    await page.goto("/jobs/no-such-job");
    await expect(page.getByText("This job isn't in our feed any more.")).toBeVisible();
    await page.getByRole("link", { name: "See your matched jobs" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("odd characters in a job id are handled", async ({ priyaPage: { page } }) => {
    await page.goto(`/jobs/${encodeURIComponent("a/b?c#d %")}`);
    await expect(page.getByText("This job isn't in our feed any more.")).toBeVisible();
  });

  test("Back to Matched Jobs returns to the list", async ({ priyaPage: { page } }) => {
    await page.goto("/jobs/e2e-job-001");
    await page.getByRole("link", { name: "Back to Matched Jobs" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("link", { name: "Matched Jobs", exact: true })).toHaveAttribute("aria-current", "page");
  });
});
