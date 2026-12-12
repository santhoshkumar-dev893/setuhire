// Runs in the "mobile" project (Pixel 7 size).
import { expect, test } from "./fixtures";

test.describe("On a phone", () => {
  test("tapping a job opens its details page (no side panel)", async ({ priyaPage: { page } }) => {
    await expect(page.getByRole("complementary", { name: "Selected job match breakdown" })).toBeHidden();
    await page.getByRole("region", { name: "Matched jobs list" }).getByRole("button", { name: /Senior Backend Engineer/ }).tap();
    await expect(page).toHaveURL(/\/jobs\/e2e-job-001$/);
    await expect(page.getByRole("heading", { level: 1, name: "Senior Backend Engineer" })).toBeVisible();
    await page.getByRole("link", { name: "Back to Matched Jobs" }).tap();
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("the top bar fits the screen and its icons still have names", async ({ priyaPage: { page } }) => {
    const nav = page.getByRole("navigation", { name: "Primary navigation" });
    await expect(nav.getByRole("link", { name: "Matched Jobs", exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Profile", exact: true })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("onboarding and job pages don't scroll sideways", async ({ priyaPage: { page } }) => {
    for (const path of ["/onboarding", "/jobs/e2e-job-008", "/jobs/e2e-job-001"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });

  test("sign out works from the phone top bar", async ({ priyaPage: { page } }) => {
    await page.getByRole("button", { name: "Sign out" }).tap();
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test("sign-in and sign-up pages fit the screen", async ({ page }) => {
    for (const path of ["/", "/sign-in", "/sign-up", "/forgot-password"]) {
      await page.goto(path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, path).toBeLessThanOrEqual(0);
    }
  });
});
