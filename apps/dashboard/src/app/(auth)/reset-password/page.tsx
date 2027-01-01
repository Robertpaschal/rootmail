import Link from "next/link";
import { AuthShell } from "@/components/app/auth-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ResetForm } from "./reset-form";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <AuthShell>
        <Card>
          <CardHeader>
            <CardTitle className="text-[1.75rem] leading-tight tracking-[-0.03em]">Choose a new password</CardTitle>
            <CardDescription>Set a new password for your account.</CardDescription>
          </CardHeader>
          <CardContent>
            {token ? (
              <ResetForm token={token} />
            ) : (
              <p className="text-sm text-destructive">
                This reset link is missing its token.{" "}
                <Link href="/forgot-password" className="underline">
                  Ask for a new one
                </Link>.
              </p>
            )}
          </CardContent>
        </Card>
    </AuthShell>
  );
}
