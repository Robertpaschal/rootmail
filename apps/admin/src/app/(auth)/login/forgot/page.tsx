import type { Metadata } from "next";
import Link from "next/link";
import { AuthShell } from "@/components/app/auth-shell";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = { title: "Reset staff password" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell
      title=<>Reset your <em>password</em></>
      description="Enter your staff email. If it has a staff account, we email it a link that works once and expires in 30 minutes."
      footer={
        <Link href="/login" className="text-muted-foreground underline underline-offset-4 hover:text-foreground">
          Back to sign in
        </Link>
      }
    >
      <ForgotForm />
    </AuthShell>
  );
}
