import type { Metadata } from "next";
import Link from "next/link";
import { api } from "@/lib/rootmail";
import type { MeResult, Organization } from "@/lib/types";
import { SettingsItem, SettingsSection, StateBadge } from "../setting-item";
import { buttonVariants } from "@/components/ui/button";
import { DeleteAccount } from "./delete-account";
import { ProfileCard } from "../profile-card";
import { WorkspaceList } from "./workspace-list";

export const metadata: Metadata = { title: "Profile · Settings" };

function joined(iso: string | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

// Profile is the answer to "who am I here, and what can I get into?".
// It used to show a bare EMAIL with no label — leaving people to guess whether
// that was their sign-in or the address their recipients see (they're different
// things, and the second one lives under Sending) — and a single WORKSPACE
// value, when nearly every account has at least two.
export default async function ProfileSettingsPage() {
  let me: MeResult | null = null;
  let org: Organization | null = null;
  const [meRes, orgRes, teamRes, billRes] = await Promise.allSettled([
    api.me(),
    api.getOrganization(),
    api.getMembers(),
    api.getBilling(),
  ]);
  if (meRes.status === "fulfilled") me = meRes.value;
  if (orgRes.status === "fulfilled") org = orgRes.value;

  const user = me?.user;
  const workspaces = me?.workspaces ?? [];
  const owners = teamRes.status === "fulfilled" ? teamRes.value.members.filter((m) => m.role === "owner") : [];
  const isOwner = owners.some((m) => m.user_id === user?.id);
  // A plan that is still being paid for is ended first, so nobody is charged for an account that's gone.
  const paying = billRes.status === "fulfilled" && billRes.value.plan.paid;
  const since = joined(user?.created_at);

  return (
    <div className="space-y-8">
      <ProfileCard
        name={user?.name ?? ""}
        email={user?.email ?? ""}
        avatarUrl={user?.avatar_url ?? null}
      />

      <SettingsSection title="Your sign-in">
        <SettingsItem
          label="Sign-in email"
          description={
            <>
              The address you sign in with, and where we send account and security mail. This is{" "}
              <strong>not</strong> the address your recipients see. That&apos;s a{" "}
              <Link href="/settings/sender" className="font-medium text-brass-text hover:underline">
                sending address
              </Link>
              , and you can have several.
            </>
          }
          value={
            <span className="flex flex-col items-end gap-1">
              <span className="font-medium text-foreground">{user?.email || "Not set"}</span>
              {user ? (
                user.email_verified ? (
                  <StateBadge tone="ok">Verified</StateBadge>
                ) : (
                  <StateBadge tone="warn">Unverified</StateBadge>
                )
              ) : null}
            </span>
          }
        />
        <SettingsItem
          label="Two-factor authentication"
          description="Managed under Security & login."
          value={
            user?.mfa_enabled ? (
              <StateBadge tone="ok">On</StateBadge>
            ) : (
              <StateBadge tone="warn">Off</StateBadge>
            )
          }
          control={
            <Link
              href="/settings/security"
              className="rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-accent"
            >
              Manage
            </Link>
          }
        />
        {since ? (
          <SettingsItem
            label="With rootmail since"
            description="When this account was created."
            value={<span className="text-muted-foreground">{since}</span>}
          />
        ) : null}
      </SettingsSection>

      <SettingsSection
        title={workspaces.length === 1 ? "Your workspace" : "Your workspaces"}
        hint={
          org?.name
            ? `Everything in the dashboard belongs to one workspace inside ${org.name}. Switching changes what the whole app shows.`
            : "Everything in the dashboard belongs to one workspace. Switching changes what the whole app shows."
        }
      >
        <WorkspaceList workspaces={workspaces} activeId={me?.active_workspace?.id ?? null} />
      </SettingsSection>

      {org && owners.length > 0 ? (
        <SettingsSection title="Leaving">
          {!isOwner ? (
            <SettingsItem
              label="Delete this account"
              description={`Only an owner can. Ask ${owners.map((o) => o.email).join(" or ")}.`}
            />
          ) : paying ? (
            <SettingsItem
              label="Delete this account"
              description="End your paid plan first, so you aren't charged again."
              control={
                <Link href="/billing" className={buttonVariants({ variant: "outline", size: "sm" })}>
                  Go to your plan
                </Link>
              }
            />
          ) : (
            <SettingsItem
              label="Delete this account"
              description={`${org.name} and everything in it. There's no way back.`}
              openLabel="Delete"
              closeLabel="Keep it"
            >
              <DeleteAccount name={org.name} />
            </SettingsItem>
          )}
        </SettingsSection>
      ) : null}

      {me?.impersonating ? (
        <p className="rounded-lg bg-secondary px-4 py-3 text-sm">
          Someone from Rootmail is signed in as you, for support.
        </p>
      ) : null}
    </div>
  );
}
