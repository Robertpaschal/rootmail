import type { Metadata } from "next";
import { AuthShell } from "@/components/app/auth-shell";
import { BootstrapForm } from "./bootstrap-form";

export const metadata: Metadata = { title: "First-run setup" };

export default function BootstrapPage() {
  return (
    <AuthShell
      title=<>Create the first <em>staff account</em></>
      description="One-time setup. It creates the first superadmin and works only while no staff exist, with your deployment's bootstrap secret."
    >
      <BootstrapForm />
    </AuthShell>
  );
}
