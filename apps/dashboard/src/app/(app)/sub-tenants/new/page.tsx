import type { Metadata } from "next";
import { ConnectionError as ConnectionErrorCard } from "@/components/app/connection-error";
import { PageHeader } from "@/components/app/page-header";
import { ApiError, ConnectionError, api } from "@/lib/rootmail";
import { ourSetup } from "@/lib/our-setup";
import { sendingProviderLabel } from "@/lib/provider-copy";
import { NewClientDomainFlow } from "./new-flow";

export const metadata: Metadata = { title: "Add a client domain" };

// Checked before the first step, so nobody publishes DNS for a client their plan
// has no room for.
export default async function NewClientDomainPage() {
  let failed: string | null = null;
  let ownAccount: string | null = null;
  let ours = ourSetup(null);
  try {
    const [, provider, access] = await Promise.all([
      api.listSubTenants(),
      api.getSendingProvider().catch(() => null),
      api.sendingAccess().catch(() => null),
    ]);
    if (provider?.byo && provider.id) ownAccount = sendingProviderLabel(provider.provider);
    ours = ourSetup(access);
  } catch (err) {
    if (err instanceof ConnectionError || err instanceof ApiError) failed = err.message;
    else failed = "An unexpected error occurred.";
  }

  if (failed) {
    return (
      <>
        <PageHeader title="Add a client domain" backHref="/sub-tenants" backLabel="Client domains" />
        <ConnectionErrorCard message={failed} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Add a client domain"
        description="Name it, publish the DNS, verify. You can stop and pick it up later."
        backHref="/sub-tenants"
        backLabel="Client domains"
      />
      <NewClientDomainFlow mockDns={process.env.DNS_VERIFY_MODE === "mock"} ownAccount={ownAccount} ours={ours} />
    </>
  );
}
