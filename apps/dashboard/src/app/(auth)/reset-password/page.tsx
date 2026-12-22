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
            <CardTitle className="text-xl">Choose a new password</CardTitle>
            <CardDescription>Set a new password for your account.</CardDescription>
          </CardHeader>
          <CardContent>
            {token ? (
              <ResetForm token={token} />
            ) : (
              <p className="text-sm text-destructive">
                This reset link is missing its token.{" "}
                <Link href="/login" className="underline">
                  Back to sign in
                </Link>.
              </p>
            )}
          </CardContent>
        </Card>
    </AuthShell>
  );
}
