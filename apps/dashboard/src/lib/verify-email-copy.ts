/** What the verify-email page says after the button, and where it sends people.
 * Signed-out visitors are sent to sign in — an email link is never a login. */
export function verifyOutcomeCopy(status: "verified" | "failed", signedIn: boolean) {
  if (status === "verified") {
    return signedIn
      ? { title: "Email verified", body: "That's your address confirmed.", href: "/", cta: "Continue to dashboard" }
      : { title: "Email verified", body: "That's your address confirmed. Sign in to carry on where you left off.", href: "/login", cta: "Sign in" };
  }
  return signedIn
    ? { title: "That link didn't work", body: "That link has expired or was already used. Send yourself a new one from the top of your dashboard.", href: "/", cta: "Back to the dashboard" }
    : { title: "That link didn't work", body: "That link has expired or was already used. Sign in and send yourself a new one.", href: "/login", cta: "Sign in" };
}
