import { AUTH_URL } from "./env";
import {
  appAlert,
  createUser,
  expect,
  lastEmail,
  PASSWORD,
  PRIYA,
  saveProfile,
  signInWithForm,
  test,
  tokenFor,
  uniqueEmail,
} from "./fixtures";
import type { Page } from "@playwright/test";

async function fillSignUp(page: Page, { name, email, password = PASSWORD, terms = true }: { name: string; email: string; password?: string; terms?: boolean }) {
  await page.goto("/sign-up");
  await page.locator('input[name="full_name"]:visible').fill(name);
  await page.locator('input[name="email"]:visible').fill(email);
  await page.locator('input[name="password"]:visible').fill(password);
  if (terms) await page.locator('input[name="terms"]:visible').check();
  await page.getByRole("button", { name: "Create Account" }).click();
}

async function mailCount(page: Page, email: string) {
  const res = await page.request.get(`${AUTH_URL}/__e2e/mailbox?email=${encodeURIComponent(email)}`);
  return (await res.json()).messages.length as number;
}

test.describe("Email sign-up", () => {
  test("sign up, open the email link, land on onboarding with the name filled in", async ({ page, request }) => {
    const email = uniqueEmail("signup");
    await fillSignUp(page, { name: "Asha Verma", email });

    await expect(page).toHaveURL(`/verify?email=${encodeURIComponent(email)}`);
    await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();

    const mail = await lastEmail(request, email, "signup");
    await page.goto(mail.confirmation_url);
    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(page.getByRole("heading", { name: "Your skills & target roles" })).toBeVisible();
    await expect(page.getByLabel("Full name")).toHaveValue("Asha Verma");
  });

  test("a password under 8 characters is refused before anything is sent", async ({ page }) => {
    const email = uniqueEmail("shortpw");
    await fillSignUp(page, { name: "Short", email, password: "abc1234" });
    await expect(page).toHaveURL(/\/sign-up$/);
    expect(await mailCount(page, email)).toBe(0);
  });

  test("the Terms box must be ticked", async ({ page }) => {
    const email = uniqueEmail("terms");
    await fillSignUp(page, { name: "No Terms", email, terms: false });
    await expect(page).toHaveURL(/\/sign-up$/);
    const termsValid = await page.locator('input[name="terms"]:visible').evaluate((el: HTMLInputElement) => el.validity.valid);
    expect(termsValid).toBe(false);
    expect(await mailCount(page, email)).toBe(0);
  });

  test("signing up again with a registered email says so", async ({ page, request }) => {
    const email = uniqueEmail("exists");
    await createUser(request, email);
    await fillSignUp(page, { name: "Again", email });
    await expect(appAlert(page)).toContainText(`You already have an account with ${email}`);
    await expect(appAlert(page).getByRole("link", { name: "reset your password" })).toHaveAttribute("href", "/forgot-password");
  });

  test("resend sends a new link, and only the newest link works", async ({ page, request }) => {
    const email = uniqueEmail("resend");
    await fillSignUp(page, { name: "Resend Test", email });
    await expect(page).toHaveURL(/\/verify\?/);
    const first = await lastEmail(request, email, "signup");

    await page.getByRole("button", { name: "Resend Link" }).click();
    await expect(page.getByRole("button", { name: "Link sent again" })).toBeDisabled();
    await expect.poll(() => mailCount(page, email)).toBe(2);
    const second = await lastEmail(request, email, "signup");
    expect(second.confirmation_url).not.toBe(first.confirmation_url);

    await page.goto(first.confirmation_url);
    await expect(page).toHaveURL(/\/sign-in\?error=expired$/);
    await expect(appAlert(page)).toContainText("That link has expired or was already used");

    await page.goto(second.confirmation_url);
    await expect(page).toHaveURL(/\/onboarding$/);
  });

  test("a link opened twice shows the expired message the second time", async ({ page, request, browser }) => {
    const email = uniqueEmail("twice");
    await fillSignUp(page, { name: "Twice", email });
    const mail = await lastEmail(request, email, "signup");
    await page.goto(mail.confirmation_url);
    await expect(page).toHaveURL(/\/onboarding$/);

    const other = await browser.newPage();
    await other.goto(mail.confirmation_url);
    await expect(other).toHaveURL(/\/sign-in\?error=expired$/);
    await other.close();
  });

  test("the /auth/confirm link from the README email templates works in any browser", async ({ page, request, browser }) => {
    const email = uniqueEmail("confirm");
    await fillSignUp(page, { name: "Token Hash", email });
    const mail = await lastEmail(request, email, "signup");

    // A different browser (no sign-up cookies), like opening the email on a phone.
    const phone = await browser.newPage();
    await phone.goto(`/auth/confirm?token_hash=${mail.token_hash}&type=email&next=/onboarding`);
    await expect(phone).toHaveURL(/\/onboarding$/);
    await phone.close();
  });

  test("a bad /auth/confirm link explains what to do", async ({ page }) => {
    await page.goto("/auth/confirm?token_hash=not-a-real-token&type=email&next=/onboarding");
    await expect(page).toHaveURL(/\/sign-in\?error=/);
    await expect(appAlert(page)).toBeVisible();
  });
});

test.describe("Email sign-in", () => {
  test("signing in before verifying asks to verify, with a resend link", async ({ page }) => {
    const email = uniqueEmail("unverified");
    await fillSignUp(page, { name: "Not Yet", email });
    await expect(page).toHaveURL(/\/verify\?/);

    await signInWithForm(page, email);
    const alert = appAlert(page);
    await expect(alert).toContainText("Please verify your email first.");
    await expect(alert.getByRole("link", { name: "Resend the link" })).toHaveAttribute("href", `/verify?email=${encodeURIComponent(email)}`);
  });

  test("a wrong password is refused", async ({ page, request }) => {
    const email = uniqueEmail("wrongpw");
    await createUser(request, email);
    await signInWithForm(page, email, "not-the-password");
    await expect(appAlert(page)).toContainText("Email or password is incorrect.");
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test("an unknown email gets the same message as a wrong password", async ({ page }) => {
    await signInWithForm(page, uniqueEmail("nobody"));
    await expect(appAlert(page)).toContainText("Email or password is incorrect.");
  });

  test("a new user who signs in goes to onboarding", async ({ page, request }) => {
    const email = uniqueEmail("noprofile");
    await createUser(request, email);
    await signInWithForm(page, email);
    await expect(page).toHaveURL(/\/onboarding$/);
  });

  test("sign out ends the session", async ({ priyaPage: { page } }) => {
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/sign-in$/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/sign-in\?next=%2Fdashboard$/);
  });
});

test.describe("Forgot and reset password", () => {
  test("reset link sets a new password and the old one stops working", async ({ page, request, ip }) => {
    const email = uniqueEmail("reset");
    await createUser(request, email);
    await saveProfile(request, await tokenFor(request, email), PRIYA, ip);

    await page.goto("/sign-in");
    await page.getByRole("link", { name: "Forgot password?" }).click();
    await expect(page).toHaveURL(/\/forgot-password$/);
    await page.locator('input[name="email"]:visible').fill(email);
    await page.getByRole("button", { name: "Send Reset Link" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();

    const mail = await lastEmail(request, email, "recovery");
    await page.goto(mail.confirmation_url);
    await expect(page).toHaveURL(/\/reset-password$/);

    await page.locator('input[name="password"]:visible').fill("Brand-New-Pass-1");
    await page.locator('input[name="confirm"]:visible').fill("Brand-New-Pass-2");
    await page.getByRole("button", { name: "Save New Password" }).click();
    await expect(appAlert(page)).toContainText("The two passwords don't match.");

    await page.locator('input[name="confirm"]:visible').fill("Brand-New-Pass-1");
    await page.getByRole("button", { name: "Save New Password" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);

    await page.getByRole("button", { name: "Sign out" }).click();
    await signInWithForm(page, email, PASSWORD);
    await expect(appAlert(page)).toContainText("Email or password is incorrect.");
    await signInWithForm(page, email, "Brand-New-Pass-1");
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("an unknown email gets the same 'check your email' screen", async ({ page }) => {
    await page.goto("/forgot-password");
    await page.locator('input[name="email"]:visible').fill(uniqueEmail("ghost"));
    await page.getByRole("button", { name: "Send Reset Link" }).click();
    await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  });

  test("opening /reset-password without a link can't change a password", async ({ page }) => {
    await page.goto("/reset-password");
    await page.locator('input[name="password"]:visible').fill("Brand-New-Pass-1");
    await page.locator('input[name="confirm"]:visible').fill("Brand-New-Pass-1");
    await page.getByRole("button", { name: "Save New Password" }).click();
    await expect(appAlert(page)).toBeVisible();
    await expect(page).toHaveURL(/\/reset-password$/);
  });
});

test.describe("Google sign-in", () => {
  async function continueWithGoogle(page: Page, from: "/sign-in" | "/sign-up", email: string, name = "") {
    await page.goto(from);
    await page.getByRole("button", { name: from === "/sign-in" ? "Continue with Google" : "Sign Up with Google" }).click();
    await expect(page.getByRole("heading", { name: "Fake Google sign-in" })).toBeVisible();
    await page.getByLabel("Google account email").fill(email);
    await page.getByLabel("Full name").fill(name);
    await page.getByRole("button", { name: "Continue" }).click();
  }

  test("a new Google user lands on onboarding with their name", async ({ page }) => {
    await continueWithGoogle(page, "/sign-up", uniqueEmail("google"), "Meera Iyer");
    await expect(page).toHaveURL(/\/onboarding$/);
    await expect(page.getByLabel("Full name")).toHaveValue("Meera Iyer");
  });

  test("a returning Google user with a profile lands on the dashboard", async ({ page, request, ip }) => {
    const email = uniqueEmail("google-back");
    await createUser(request, email);
    await saveProfile(request, await tokenFor(request, email), PRIYA, ip);
    await continueWithGoogle(page, "/sign-in", email);
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("cancelling on Google returns to sign-in with a message", async ({ page }) => {
    await page.goto("/sign-in");
    await page.getByRole("button", { name: "Continue with Google" }).click();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page).toHaveURL(/\/sign-in\?error=/);
    await expect(appAlert(page)).toBeVisible();
  });
});
