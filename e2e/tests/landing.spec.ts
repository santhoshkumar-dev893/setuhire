import { createUser, expect, PASSWORD, PRIYA, saveProfile, test, tokenFor, uniqueEmail } from "./fixtures";

test.describe("Landing page and route guards", () => {
  test("landing page explains the product and links to both sign-in pages", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Jobs ranked for you" })).toBeVisible();
    await page.getByRole("link", { name: "Create an account" }).click();
    await expect(page).toHaveURL(/\/sign-up$/);
    await page.goto("/");
    await page.getByRole("link", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  for (const path of ["/dashboard", "/onboarding", "/jobs/e2e-job-001"]) {
    test(`signed-out visit to ${path} goes to sign-in and comes back after`, async ({ page, request, ip }) => {
      await page.goto(path);
      await expect(page).toHaveURL(`/sign-in?next=${encodeURIComponent(path)}`);

      const email = uniqueEmail("guard");
      await createUser(request, email);
      await saveProfile(request, await tokenFor(request, email), PRIYA, ip);
      await page.locator('input[name="email"]:visible').fill(email);
      await page.locator('input[name="password"]:visible').fill(PASSWORD);
      await page.getByRole("button", { name: "Sign In with Email" }).click();
      await expect(page).toHaveURL(path);
    });
  }

  for (const next of ["https://evil.example/", "//evil.example/", "/\\evil.example"]) {
    test(`sign-in ignores an outside "next" (${next})`, async ({ page, request, ip }) => {
      const email = uniqueEmail("redirect");
      await createUser(request, email);
      await saveProfile(request, await tokenFor(request, email), PRIYA, ip);
      await page.goto(`/sign-in?next=${encodeURIComponent(next)}`);
      await page.locator('input[name="email"]:visible').fill(email);
      await page.locator('input[name="password"]:visible').fill(PASSWORD);
      await page.getByRole("button", { name: "Sign In with Email" }).click();
      await expect(page).toHaveURL(/localhost:3100\/dashboard$/);
    });
  }

  test("signed-in users are sent from the sign-in pages to the dashboard", async ({ priyaPage: { page } }) => {
    for (const path of ["/sign-in", "/sign-up", "/forgot-password"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/dashboard$/);
    }
  });

  test("a hand-made session cookie doesn't get past the guard", async ({ page, context }) => {
    // A token signed with another key must not count as signed in.
    const header = Buffer.from(JSON.stringify({ alg: "ES256", kid: "forged", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(
      JSON.stringify({ sub: "00000000-0000-0000-0000-000000000000", aud: "authenticated", exp: 4102444800, role: "authenticated" }),
    ).toString("base64url");
    const session = { access_token: `${header}.${payload}.AAAA`, refresh_token: "x", expires_at: 4102444800, token_type: "bearer", user: {} };
    await context.addCookies([
      {
        name: "sb-localhost-auth-token",
        value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"),
        url: "http://localhost:3100",
      },
    ]);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/sign-in\?next=%2Fdashboard$/);
  });
});
