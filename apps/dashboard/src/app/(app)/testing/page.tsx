import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, CircleDashed, XCircle } from "lucide-react";
import { ConnectionError as ConnectionErrorCard } from "@/components/app/connection-error";
import { PageHeader } from "@/components/app/page-header";
import { SandboxToggle } from "@/components/app/sandbox-toggle";
import { MessageStatusBadge } from "@/components/app/status-badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApiError, ConnectionError, api } from "@/lib/rootmail";
import type { Message, MessageStatus, TestRecipient } from "@/lib/types";
import { OUTCOME_LABEL, SCENARIO } from "@/lib/test-outcomes";
import { Scenarios } from "./scenarios";
import { TestInboxes } from "./test-inboxes";
import { runsLeft } from "@/lib/runs-left";
import { RelativeTime } from "@/components/app/local-time";

export const metadata: Metadata = { title: "Testing" };

/** Testing: try it on a real inbox first, then on addresses that always bounce or complain. */

/** Did the send end where the scenario promised? */
function verdict(expected: TestRecipient["outcome"] | undefined, status: MessageStatus) {
  if (!expected) return null;
  if (status === "queued" || status === "sending" || status === "sent") return "pending" as const;
  const ok =
    expected === "bounced"
      ? status === "bounced"
      : expected === "complained"
        ? status === "complained"
        : expected === "suppressed"
          ? status === "suppressed" || status === "bounced"
          : status === "delivered";
  return ok ? ("match" as const) : ("mismatch" as const);
}

export default async function TestingPage() {
  const [identity, access, bill] = await Promise.allSettled([api.me(), api.sendingAccess(), api.getBilling()]);
  const me = identity.status === "fulfilled" ? identity.value : null;
  let recipients: TestRecipient[] = [];
  let runs: Message[] = [];
  let sandboxMail: Message[] = [];
  let sandbox = false;
  let sandboxId: string | null = null;
  let liveId: string | null = null;
  let liveName: string | null = null;
  let failed: string | null = null;
  let errStatus: number | undefined;

  try {
    const [cat, me] = await Promise.all([api.listTestRecipients(), api.me().catch(() => null)]);
    recipients = cat.data;
    const active = me?.active_workspace ?? me?.workspaces?.[0] ?? null;
    sandbox = active?.environment === "test";
    sandboxId = me?.workspaces?.find((w) => w.environment === "test")?.id ?? null;
    const live = me?.workspaces?.find((w) => w.environment === "live") ?? null;
    liveId = live?.id ?? null;
    liveName = live?.name ?? null;
    const [tests, sbx] = await Promise.all([
      api.listMessages({ test: true, limit: 20 }),
      sandbox ? api.listMessages({ sandbox: true, limit: 20 }) : Promise.resolve({ data: [] as Message[] }),
    ]);
    runs = tests.data;
    // Test-recipient runs have their own table above — don't show them twice.
    sandboxMail = sbx.data.filter((m) => !m.test_recipient);
  } catch (err) {
    if (err instanceof ConnectionError || err instanceof ApiError) {
      failed = err.message;
      errStatus = err instanceof ApiError ? err.status : undefined;
    } else {
      failed = "An unexpected error occurred.";
    }
  }

  const cost = runsLeft(bill.status === "fulfilled" ? bill.value : null, sandbox);
  const bySlug = new Map(recipients.map((r) => [r.slug, r]));

  return (
    <>
      <PageHeader
        title="Testing"
        description="Try an email on a real inbox, and see what a bounce or a complaint looks like before one happens."
      />

      <div className="mb-8 space-y-6">
        <TestInboxes initial={access.status === "fulfilled" ? access.value : null} email={me?.user.email ?? ""} beta={Boolean(me?.beta)} error={access.status === "rejected" ? "Couldn't load your test inboxes. Press Check again." : undefined} />
      </div>

      {failed ? (
        <ConnectionErrorCard message={failed} status={errStatus} />
      ) : (
        <div className="space-y-10">
          <section className="space-y-4">
            <div>
              <h2 className="text-lg font-semibold">See what happens when…</h2>
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                These addresses belong to Amazon and answer the same way every time.
                {cost ? ` ${cost.text}` : ""}
              </p>
            </div>
            <Scenarios recipients={recipients} blocked={cost?.none ?? false} />
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold">What happened</h2>
            {runs.length === 0 ? (
              <p className="rounded-2xl bg-ink/[0.035] p-5 text-sm text-muted-foreground">
                Run one above and it shows here, with what should happen next to what did.
              </p>
            ) : (
              <Card>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Test</TableHead>
                        <TableHead>Should end as</TableHead>
                        <TableHead>Now</TableHead>
                        <TableHead>Result</TableHead>
                        <TableHead className="text-right">Sent</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {runs.map((m) => {
                        const def = m.test_recipient ? bySlug.get(m.test_recipient) : undefined;
                        const v = verdict(def?.outcome, m.status);
                        return (
                          <TableRow key={m.id}>
                            <TableCell className="font-medium">
                              <Link href={`/messages/${m.id}`} className="hover:underline">
                                {def ? SCENARIO[def.outcome].title : m.to}
                              </Link>
                            </TableCell>
                            <TableCell className="text-muted-foreground">
                              {def ? OUTCOME_LABEL[def.outcome] : "Nothing set"}
                            </TableCell>
                            <TableCell>
                              <MessageStatusBadge status={m.status} />
                            </TableCell>
                            <TableCell>
                              {v === "match" ? (
                                <span className="inline-flex items-center gap-1 text-xs font-medium">
                                  <CheckCircle2 className="size-3.5 text-brass-text" /> As expected
                                </span>
                              ) : v === "mismatch" ? (
                                <span className="inline-flex items-center gap-1 text-xs font-medium text-stopped">
                                  <XCircle className="size-3.5" /> Unexpected
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                                  <CircleDashed className="size-3.5" /> Waiting
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-right text-muted-foreground">
                              <RelativeTime iso={m.created_at} />
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            )}
            {runs.length > 0 ? (
              <p className="text-xs text-muted-foreground">
                A bounce or a complaint comes in a moment after the send. Refresh if one still says Waiting.
              </p>
            ) : null}
          </section>

          <section className="space-y-4">
            <Card>
              <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
                <div className="min-w-0 flex-1 basis-72">
                  <h2 className="text-lg font-semibold">Sandbox</h2>
                  <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
                    A second workspace for developers, with its own API keys and data. Mail sent there is made and
                    kept, but never leaves.
                  </p>
                </div>
                <SandboxToggle sandboxId={sandboxId} liveId={liveId} liveName={liveName} inSandbox={sandbox} />
              </CardContent>
            </Card>

            {sandbox ? (
              <>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <h2 className="text-lg font-semibold">Sandbox mail</h2>
                </div>
                {sandboxMail.length === 0 ? (
                  <p className="rounded-2xl bg-ink/[0.035] p-5 text-sm text-muted-foreground">
                    Send with the sandbox API key or the composer, and the message shows here in full.
                  </p>
                ) : (
                  <Card>
                    <CardContent className="p-0">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Status</TableHead>
                            <TableHead>To</TableHead>
                            <TableHead>Subject</TableHead>
                            <TableHead className="text-right">Received</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {sandboxMail.map((m) => (
                            <TableRow key={m.id}>
                              <TableCell>
                                <MessageStatusBadge status={m.status} />
                              </TableCell>
                              <TableCell className="font-medium">
                                <Link href={`/messages/${m.id}`} className="hover:underline">
                                  {m.to}
                                </Link>
                              </TableCell>
                              <TableCell className="max-w-[320px] truncate text-muted-foreground">
                                <Link href={`/messages/${m.id}`} className="hover:underline">
                                  {m.subject}
                                </Link>
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-right text-muted-foreground">
                                <RelativeTime iso={m.created_at} />
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </CardContent>
                  </Card>
                )}
              </>
            ) : null}
          </section>
        </div>
      )}
    </>
  );
}
