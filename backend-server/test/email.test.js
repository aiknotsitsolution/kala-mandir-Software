import test from "node:test";
import assert from "node:assert/strict";
import { renderBrandedEmail, renderLoginNotificationEmail } from "../src/services/email.js";
import { issueEmailOtp } from "../src/services/authChallenges.js";

test("renders a branded OTP email in HTML and plain text", () => {
  const message = renderBrandedEmail({
    preheader: "Sign-in code",
    eyebrow: "Secure sign-in",
    title: "Verify your email",
    greeting: "Asha",
    message: "Use this code to sign in.",
    otpCode: "012345",
    note: "Expires in one minute.",
  });

  assert.match(message.html, /KALA MANDIR/);
  assert.match(message.html, /letter-spacing:9px/);
  assert.match(message.html, /012345/);
  assert.match(message.text, /Your verification code: 012345/);
  assert.match(message.text, /Expires in one minute/);
});

test("escapes dynamic details and formats a secure action link", () => {
  const message = renderBrandedEmail({
    preheader: "Student portal",
    eyebrow: "Student portal",
    title: "Registration verified",
    greeting: "<script>alert(1)</script>",
    message: "Choose your password.",
    details: [{ label: "Student ID", value: "<b>123</b>" }],
    action: { label: "Set password", url: "https://example.test/set-password?a=1&b=2" },
  });

  assert.match(message.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(message.html, /&lt;b&gt;123&lt;\/b&gt;/);
  assert.match(message.html, /href="https:\/\/example\.test\/set-password\?a=1&amp;b=2"/);
  assert.match(message.text, /Student ID: <b>123<\/b>/);
});

test("renders a login notification for the user who signed in", () => {
  const message = renderLoginNotificationEmail({
    name: "Asha Kapoor",
    signedInAt: new Date("2026-12-07T04:30:00.000Z"),
  });

  assert.equal(message.subject, "New sign-in to your Kala Mandir account");
  assert.match(message.text, /Hello Asha Kapoor/);
  assert.match(message.text, /Your Kala Mandir account was just signed in/);
  assert.match(message.text, /Date and time \(IST\):/);
  assert.match(message.html, /reset your password/);
});

test("only allows email OTP issuance for password resets", async () => {
  await assert.rejects(
    issueEmailOtp({ userId: "user-1", email: "asha@example.com", purpose: "login" }),
    { code: "otp_purpose_invalid" },
  );
});
