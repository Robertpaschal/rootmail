import Link from "next/link";
import { Fingerprint, ShieldCheck, UserPlus, Users } from "lucide-react";
import { ConnectionError as ConnectionErrorCard } from "@/components/app/connection-error";
import { EmptyState } from "@/components/app/empty-state";
import { PageHeader } from "@/components/app/page-header";
import { Reveal } from "@/components/app/motion";
import { PlanPlaces } from "@/components/app/plan-places";
import { InlineReveal } from "@/components/app/reveal-panel";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { ApiError, ConnectionError, api } from "@/lib/rootmail";
import { ROLE_NAME, canManage } from "@/lib/team";
import type { MembersResult } from "@/lib/types";
import { InviteForm, NewInviteLink, RevokeInvite } from "./invite-form";
import { MemberActions } from "./member-actions";
import { RolesSection } from "./roles-section";
import { SsoSection } from "./sso-section";
import { LocalTime, RelativeTime } from "@/components/app/local-time";

type Tab = "people" | "roles" | "sso";

// ONE Team hub: the people, the roles that define what they can do, and the
// single sign-on they use to get in. Three facets of the same thing — never
// three scattered sections.
const TABS: { id: Tab; label: string; short?: string; icon: typeof Users }[] = [
  { id: "people", label: "People", icon: Users },
  { id: "roles", label: "Roles", icon: ShieldCheck },
  { id: "sso", label: "Single sign-on", short: "SSO", icon: Fingerprint },
];

const TAB_DESC: Record<Tab, string> = {
  people: "Invite teammates to your workspace.",
  roles: "What each teammate can do. Built-in roles on every plan, custom roles when you need them.",
  sso: "Your team signs in with Okta, Microsoft Entra ID or Google Workspace.",
};

function TabStrip({ active }: { active: Tab }) {
  return (
    <div className="inline-flex rounded-lg bg-secondary/60 p-1">
      {TABS.map((t) => {
        const on = t.id === active;
        return (
          <Link
            key={t.id}
            href={t.id === "people" ? "/members" : `/members?tab=${t.id}`}
            aria-current={on ? "page" : undefined}
            className={cn(
              "inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              on ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <t.icon className="size-3.5" />
            {t.short ? (
              <>
                <span className="sm:hidden">{t.short}</span>
                <span className="max-sm:hidden">{t.label}</span>
              </>
            ) : (
              t.label
            )}
          </Link>
        );
      })}
    </div>
  );
}

async function PeopleSection() {
  let data: MembersResult | null = null;
  let failed: string | null = null;
  let errStatus: number | undefined;
  try {
    data = await api.getMembers();
  } catch (err) {
    if (err instanceof ConnectionError || err instanceof ApiError) {
      failed = err.message;
      errStatus = err instanceof ApiError ? err.status : undefined;
    } else {
      failed = "An unexpected error occurred.";
    }
  }

  if (failed || !data) {
    return <ConnectionErrorCard message={failed ?? "No data."} status={errStatus} />;
  }

  // Nothing can be bought while paid plans are closed, so the button doesn't promise it.
  const onSale = (await api.getBilling().catch(() => null))?.purchases_open !== false;
  const me = (await api.me().catch(() => null))?.user.id;

  let customRoles: { id: string; name: string }[] = [];
  try {
    customRoles = (await api.listRoles()).data.map((r) => ({ id: r.id, name: r.name }));
  } catch {
    // The built-in roles still work.
  }

  const { seats, members, invitations } = data;
  const full = seats.capacity !== -1 && seats.used >= seats.capacity;
  // Free is for two. A paid team is as big as it needs to be, so it has no count to watch.
  const small = seats.capacity !== -1 && seats.capacity <= 5;

  return (
    <Reveal className="space-y-6">
      {members.some((m) => !m.active_on_plan) ? (
        <PlanPlaces
          kind="members"
          max={seats.capacity}
          choices={members.map((m) => ({ id: m.id, name: m.name ?? m.email, detail: m.role === "owner" ? "Owner" : m.email, owner: m.role === "owner" }))}
          active={members.filter((m) => m.active_on_plan).map((m) => m.id)}
        />
      ) : null}
      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <div className="flex items-center gap-2">
            <CardTitle className="text-base">Members</CardTitle>
            {small ? <Badge variant="secondary">{`${seats.used} of ${seats.capacity}`}</Badge> : null}
          </div>
          {/* View-first: the invite form is revealed on demand, not always open. */}
          {full && small ? (
            <a href="/billing/change" className={cn(buttonVariants({ size: "sm" }))}>
              <UserPlus className="size-4" /> {onSale ? "Get room for more people" : "See the plans"}
            </a>
          ) : (
            <InlineReveal triggerLabel="Invite teammate" panelClassName="basis-full">
              <div className="mt-2 rounded-2xl bg-ink/[0.035] p-4">
                <InviteForm customRoles={customRoles} />
              </div>
            </InlineReveal>
          )}
        </CardHeader>
        <CardContent className="p-0">
          {members.length === 0 ? (
            <div className="px-6 pb-6">
              <EmptyState scene="people"
                icon={<Users className="size-6" />}
                title="You run this workspace alone so far"
                description="Invite teammates to send, manage content or handle billing."
              />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead>
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="font-medium">
                      {m.email}
                      {m.active_on_plan ? null : (
                        <span className="block text-sm font-normal text-muted-foreground">Can&apos;t sign in on this plan</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={m.role === "owner" ? "default" : "secondary"}>{ROLE_NAME[m.role] ?? m.role}</Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      <RelativeTime iso={m.created_at} />
                    </TableCell>
                    <TableCell className="text-right">
                      {canManage(me, m, members) ? (
                        <MemberActions id={m.id} email={m.email} role={m.role} customRoles={customRoles} />
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {invitations.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Pending invitations</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <ul>
              {invitations.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-6 py-3">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="truncate font-medium">{i.email}</p>
                    <p className="text-sm text-muted-foreground">
                      {ROLE_NAME[i.role] ?? i.role}, open until{" "}
                      <LocalTime iso={i.expires_at} mode="day" />
                    </p>
                  </div>
                  <NewInviteLink id={i.id} />
                  <RevokeInvite id={i.id} email={i.email} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </Reveal>
  );
}

export default async function TeamPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const sp = await searchParams;
  const tab: Tab = sp.tab === "roles" || sp.tab === "sso" ? sp.tab : "people";

  return (
    <>
      <PageHeader title="Team" description={TAB_DESC[tab]} actions={<TabStrip active={tab} />} />
      {tab === "people" ? <PeopleSection /> : tab === "roles" ? <RolesSection /> : <SsoSection />}
    </>
  );
}
