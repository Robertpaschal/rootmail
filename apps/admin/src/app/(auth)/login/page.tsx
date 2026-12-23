import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell } from "@/components/app/auth-shell";
import { adminApi } from "@/lib/admin-api";
import { getStaffToken } from "@/lib/session";
import { BootstrapForm } from "../bootstrap/bootstrap-form";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ reset?: string }> }) {
  const { reset } = await searchParams;
  // Soft auto-skip: a still-valid session goes straight in. An expired session
  // (or unreachable API) just falls through to the form — no redirect loop.
  const token = await getStaffToken();
  if (token) {
    const ok = await adminApi
      .me()
      .then(() => true)
      .catch(() => false);
    if (ok) redirect("/");
  }

  // Before any staff exists, the login page IS the first-run setup: create the
  // first superadmin right here (gated by the bootstrap secret). Once one exists,
  // it's the normal sign-in.
  const needsBootstrap = await adminApi
    .status()
    .then((s) => s.needs_bootstrap)
    .catch(() => false);

  return (
    <AuthShell
      title={needsBootstrap ? <>Create the first <em>superadmin</em></> : <>Staff <em>sign in</em></>}
      description={
        needsBootstrap
          ? "No staff exist yet. Set up the first account with your deployment's bootstrap secret."
          : reset
            ? "Password changed. Sign in with your new password."
            : "Internal access only. Every sign-in is audited."
      }
    >
      {needsBootstrap ? <BootstrapForm /> : <LoginForm />}
    </AuthShell>
  );
}
