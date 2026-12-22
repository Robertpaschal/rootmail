import type { ReactNode } from "react";
import { ActionForm } from "@/components/app/action-form";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  Kanban,
  ListChecks,
  Plus,
  Rows3,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  TrendingUp,
  Upload,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { audienceFromTagAction, unsubscribeContact } from "./actions";
import { deleteList } from "../lists/actions";
import { AddPeople, AddPeopleStandalone } from "./add-people";
import { NewAudience, NewAudienceForm } from "./new-audience";
import { ConnectionError as ConnectionErrorCard } from "@/components/app/connection-error";
import { EmptyState } from "@/components/app/empty-state";
import { FocusedTask } from "@/components/app/focused-task";
import { PageHeader } from "@/components/app/page-header";
import { Reveal } from "@/components/app/motion";
import { ContactStatusBadge } from "@/components/app/status-badge";
import { SubmitButton } from "@/components/app/submit-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { LocalTime } from "@/components/app/local-time";
import { relativeTime } from "@/lib/format";
import { ApiError, ConnectionError, api } from "@/lib/rootmail";
import { cn } from "@/lib/utils";
import type { Contact, ContactList, ContactsBrowse, ContactStagesSummary, ListTag } from "@/lib/types";
import { CONTACT_STAGES, STAGE_META, type ContactStage } from "@/lib/stages";
import { CrmBoard, type BoardColumn } from "./crm-board";

// 20 a page. Twenty-five was an arbitrary number that filled more than a
// screen, so the pager was already off-view by the time you wanted it.
const PAGE_SIZE = 20;
const STATUSES = ["active", "unsubscribed", "bounced", "complained"] as const;

interface Params {
  tab?: string;
  q?: string;
  tag?: string;
  status?: string;
  stage?: string;
  view?: string; // "board" → the lifecycle kanban; default table
  page?: string;
  email?: string;
  add?: string; // "one" | "import" → open the Add-people panel in that mode
  create?: string; // "1" → open the New-audience panel
  notice?: string; // a message bounced back from a one-click action
  notice_link?: string; // optional in-app link that resolves the notice
}

/** Build a /contacts URL, dropping empty params. */
function hubUrl(p: Partial<Params>): string {
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(p)) if (v) usp.set(k, v);
  const s = usp.toString();
  return s ? `/contacts?${s}` : "/contacts";
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5">
      <dt className="shrink-0 text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-right text-sm font-medium">{children}</dd>
    </div>
  );
}

// The one roof for people + audiences: everyone you email lives on the People
// tab (add by hand or import — no separate Import page), tags mark subsets you
// can filter by and promote to audiences, and the Audiences tab holds the named
// groups campaigns send to.
export default async function AudienceHubPage({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const tab = sp.tab === "audiences" ? "audiences" : "people";
  const page = Math.max(1, Number(sp.page) || 1);
  const status = STATUSES.includes(sp.status as (typeof STATUSES)[number]) ? sp.status : undefined;
  const stage = CONTACT_STAGES.includes(sp.stage as ContactStage) ? (sp.stage as ContactStage) : undefined;
  const view = sp.view === "board" ? "board" : "table";

  let browse: ContactsBrowse | null = null;
  let stages: ContactStagesSummary | null = null;
  let board: BoardColumn[] = [];
  let tags: ListTag[] = [];
  let lists: ContactList[] = [];
  let person: Contact | null = null;
  let personMissing = false;
  let personSuppressed: boolean | null = null;
  let failed: string | null = null;
  let errStatus: number | undefined;

  try {
    [tags, lists] = await Promise.all([
      api.contactTags().then((r) => r.data),
      api.listLists().then((r) => r.data),
    ]);
    // Both tabs need this: it carries the workspace's true people total, which
    // is what the tab strip counts. Fetching it only on the People tab is why
    // that badge vanished the moment you looked at Audiences.
    stages = await api.contactStages().catch(() => null);
    if (tab === "people") {
      if (view === "board") {
        // One slim page per column; the strip's counts carry the true totals and
        // each column hands off to the table for the long tail.
        const cols = await Promise.all(
          CONTACT_STAGES.map((st) => api.browseContacts({ stage: st, limit: 40 }).catch(() => null)),
        );
        board = CONTACT_STAGES.map((st, i) => ({
          stage: st,
          count: stages?.stages[st] ?? cols[i]?.total ?? 0,
          contacts: cols[i]?.data ?? [],
        }));
      }
      browse = await api.browseContacts({
        q: sp.q || undefined,
        tag: sp.tag || undefined,
        status,
        stage,
        limit: PAGE_SIZE,
        offset: (page - 1) * PAGE_SIZE,
      });
      if (sp.email) {
        personSuppressed = await api
          .checkSuppression(sp.email)
          .then((r) => r.suppressed)
          .catch(() => null);
        try {
          person = await api.getContact(sp.email);
        } catch (err) {
          if (err instanceof ApiError && err.status === 404) personMissing = true;
          else throw err;
        }
      }
    }
  } catch (err) {
    if (err instanceof ConnectionError || err instanceof ApiError) {
      failed = err.message;
      errStatus = err instanceof ApiError ? err.status : undefined;
    } else failed = "An unexpected error occurred.";
  }

  if (failed) {
    return (
      <>
        <PageHeader title="Audience" description="Everyone you email, in one place." />
        <ConnectionErrorCard message={failed} status={errStatus} />
      </>
    );
  }

  const totalPeople = browse?.total ?? 0;
  // Everyone in the workspace, regardless of the filters on screen — the tab
  // strip counts the section, and the filtered figure has its own home in the
  // paging line ("1–50 of 5").
  const everyone = stages?.total ?? totalPeople;
  const activeFilters = Boolean(sp.q || sp.tag || status || stage);
  const noPeopleAtAll = tab === "people" && everyone === 0 && !activeFilters;
  const pages = Math.max(1, Math.ceil(totalPeople / PAGE_SIZE));

  return (
    <>
      <PageHeader
        title="Audience"
        description="Everyone you email, in one place — add or import people, slice them by tag, and group them into the audiences your campaigns send to."
      />

      {/* Tabs: People | Audiences */}
      <Reveal>
        <div className="mb-6 flex gap-1 rounded-lg bg-secondary/50 p-1 sm:w-fit">
          {(
            [
              { id: "people", label: "People", icon: Users, count: everyone },
              { id: "audiences", label: "Audiences", icon: ListChecks, count: lists.length },
            ] as const
          ).map((t) => {
            const active = tab === t.id;
            return (
              <Link
                key={t.id}
                href={hubUrl({ tab: t.id === "people" ? undefined : t.id })}
                className={cn(
                  "flex flex-1 items-center justify-center gap-1.5 rounded-md px-4 py-1.5 text-sm font-medium transition-colors sm:flex-none",
                  active ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <t.icon className="size-4" /> {t.label}
                {t.count !== null ? (
                  <span className="text-xs tabular-nums text-muted-foreground">{t.count.toLocaleString()}</span>
                ) : null}
              </Link>
            );
          })}
        </div>
      </Reveal>

      {tab === "people" ? (
        <Reveal className="space-y-4" delay={0.05}>
          {/* A message bounced back from a one-click action (e.g. plan quota). */}
          {sp.notice ? (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-acted/50 bg-acted-tint px-4 py-3 text-sm text-acted">
              <span>{sp.notice}</span>
              {sp.notice_link?.startsWith("/") ? (
                <Link href={sp.notice_link} className="font-medium underline">See plans</Link>
              ) : null}
              <Link href={hubUrl({ q: sp.q, tag: sp.tag, status })} className="ml-auto rounded p-1 text-acted/70 hover:text-acted dark:hover:text-acted" aria-label="Dismiss">
                <X className="size-4" />
              </Link>
            </div>
          ) : null}

          {/* Person detail — shown when a row (or a deep link) opens someone. */}
          {sp.email ? (
            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <CardTitle className="min-w-0 truncate text-base">{sp.email}</CardTitle>
                <div className="flex items-center gap-2">
                  {personSuppressed !== null ? (
                    personSuppressed ? (
                      <Badge variant="destructive"><ShieldAlert /> Suppressed</Badge>
                    ) : (
                      <Badge variant="success"><ShieldCheck /> Not suppressed</Badge>
                    )
                  ) : null}
                  <Link
                    href={hubUrl({ q: sp.q, tag: sp.tag, status })}
                    className="rounded p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground"
                    aria-label="Close"
                  >
                    <X className="size-4" />
                  </Link>
                </div>
              </CardHeader>
              <CardContent className="divide-y pt-0">
                {personMissing ? (
                  <p className="py-2 text-sm text-muted-foreground">
                    No contact record for this email yet — it can still be suppressed. Add them with “Add people”.
                  </p>
                ) : person ? (
                  <>
                    <DetailRow label="Status"><ContactStatusBadge status={person.status} /></DetailRow>
                    <DetailRow label="Name">{person.name ?? "—"}</DetailRow>
                    <DetailRow label="Phone">{person.phone ?? "—"}</DetailRow>
                    <DetailRow label="Tags">
                      {person.tags.length ? <span className="font-mono text-xs">{person.tags.join(", ")}</span> : "—"}
                    </DetailRow>
                    <DetailRow label="Added"><LocalTime iso={person.created_at} /></DetailRow>
                    <div className="flex items-center justify-between gap-4 py-2.5">
                      <span className="text-sm text-muted-foreground">Subscription</span>
                      {person.status === "unsubscribed" ? (
                        <Button variant="outline" size="sm" disabled>Unsubscribed</Button>
                      ) : (
                        <ActionForm action={unsubscribeContact}>
                          <input type="hidden" name="email" value={person.email} />
                          <SubmitButton variant="outline" size="sm" pendingLabel="Working…">Unsubscribe</SubmitButton>
                        </ActionForm>
                      )}
                    </div>
                  </>
                ) : null}
              </CardContent>
            </Card>
          ) : null}

          {noPeopleAtAll ? (
            <>
              {/* Chosen a door? Then show that door, not the hallway. The three
                  cards below have done their job and would only compete with the
                  form for attention — which is what stacking them did. */}
              {sp.add ? (
                <FocusedTask
                  title={sp.add === "import" ? "Import your people" : "Add someone"}
                  description={
                    sp.add === "import"
                      ? "Bring a CSV from your old provider — tags and details come along, and you can drop everyone straight into an audience."
                      : "One person, by hand. Perfect for testing the whole flow end to end before you import."
                  }
                  backHref={hubUrl({})}
                  backLabel="Back to your audience"
                >
                  <AddPeopleStandalone
                    lists={lists.map((l) => ({ id: l.id, name: l.name }))}
                    initialMode={sp.add === "import" ? "import" : "one"}
                  />
                </FocusedTask>
              ) : (
              <>
              {/* The empty CRM sells its own doors: grow, bring, or add. */}
              <div className="rounded-lg border border-dashed p-8 text-center">
                <span className="mx-auto grid size-12 place-items-center rounded-xl bg-brass-tint text-brass-text">
                  <Users className="size-6" />
                </span>
                <h2 className="mt-3 text-lg font-semibold">Your customers will live here</h2>
                <p className="mx-auto mt-1 max-w-lg text-sm text-muted-foreground">
                  Every person you email becomes a profile you can manage — stages, tags, notes, and their whole
                  history. Three ways to get the first ones in:
                </p>
                <div className="mx-auto mt-5 grid max-w-2xl gap-3 sm:grid-cols-3">
                  <Link href="/contacts?tab=audiences" className="rounded-lg border p-4 text-left transition-colors hover:border-primary/50">
                    <TrendingUp className="size-5 text-brass-text" />
                    <p className="mt-2 text-sm font-semibold">Grow</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">Turn on signup for an audience — share the page or embed the form; people add themselves.</p>
                  </Link>
                  <Link href={hubUrl({ add: "import" })} className="rounded-lg border p-4 text-left transition-colors hover:border-primary/50">
                    <Upload className="size-5 text-brass-text" />
                    <p className="mt-2 text-sm font-semibold">Import</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">Bring a CSV from your old provider — tags and details come along.</p>
                  </Link>
                  <Link href={hubUrl({ add: "one" })} className="rounded-lg border p-4 text-left transition-colors hover:border-primary/50">
                    <UserPlus className="size-5 text-brass-text" />
                    <p className="mt-2 text-sm font-semibold">Add by hand</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">Type one person in — perfect for testing the whole flow end to end.</p>
                  </Link>
                </div>
              </div>
              </>
              )}
            </>
          ) : (
            <>
              <AddPeople
                lists={lists.map((l) => ({ id: l.id, name: l.name }))}
                defaultOpen={sp.add != null}
                defaultMode={sp.add === "import" ? "import" : "one"}
              />

              {/* The lifecycle pipeline — your relationships at a glance. Click a
                  stage to filter; every count is live. */}
              {stages ? (
                <div className="flex flex-wrap items-stretch gap-2">
                  <Link
                    href={hubUrl({ view: sp.view })}
                    className={cn(
                      "flex min-w-24 flex-1 flex-col rounded-lg border px-3 py-2 transition-colors hover:border-primary/40",
                      !stage && "border-primary ring-1 ring-primary/30",
                    )}
                  >
                    <span className="text-[12.5px] font-medium text-muted-foreground">Everyone</span>
                    <span className="text-lg font-bold tabular-nums">{everyone.toLocaleString()}</span>
                  </Link>
                  {CONTACT_STAGES.map((st) => {
                    const meta = STAGE_META[st];
                    const active = stage === st;
                    return (
                      <Link
                        key={st}
                        href={active ? hubUrl({ view: sp.view }) : hubUrl({ stage: st, view: sp.view })}
                        title={meta.hint}
                        className={cn(
                          "flex min-w-24 flex-1 flex-col rounded-lg border px-3 py-2 transition-colors hover:border-primary/40",
                          active && "border-primary ring-1 ring-primary/30",
                        )}
                      >
                        <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-muted-foreground">
                          <span className={cn("size-1.5 rounded-full", meta.dot)} /> {meta.label}
                        </span>
                        <span className="text-lg font-bold tabular-nums">{(stages.stages[st] ?? 0).toLocaleString()}</span>
                      </Link>
                    );
                  })}
                </div>
              ) : null}

              {/* How you want to look at them — its own centred row, under the
                  stage boxes. It used to ride on the end of that flex row, where
                  it competed with the counts for the same eye-line and got
                  squeezed to the right edge on narrow screens. It is a choice
                  about the WHOLE view below, so it sits between the two. */}
              <div className="flex justify-center">
                <div className="flex items-center gap-1 rounded-lg bg-secondary/50 p-1">
                  <Link
                    href={hubUrl({ q: sp.q, tag: sp.tag, status, stage })}
                    className={cn(
                      "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium",
                      view === "table" ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Rows3 className="size-3.5" /> Table
                  </Link>
                  <Link
                    href={hubUrl({ q: sp.q, tag: sp.tag, status, stage, view: "board" })}
                    className={cn(
                      "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium",
                      view === "board" ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Kanban className="size-3.5" /> Board
                  </Link>
                </div>
              </div>

              {view === "board" ? (
                <CrmBoard columns={board} />
              ) : (
                <>
              {/* Search + filters (plain GET — the URL is the state). */}
              <form action="/contacts" method="get" className="flex flex-wrap items-center gap-2">
                {sp.tag ? <input type="hidden" name="tag" value={sp.tag} /> : null}
                <div className="relative">
                  <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input name="q" defaultValue={sp.q ?? ""} placeholder="Search by email or name…" className="w-64 pl-8" />
                </div>
                <Select name="status" defaultValue={status ?? ""} className="w-40">
                  <option value="">Any status</option>
                  {STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </Select>
                <Button type="submit" variant="secondary" size="sm">Filter</Button>
                {activeFilters ? (
                  <Link href="/contacts" className="text-sm text-muted-foreground hover:text-foreground">Clear</Link>
                ) : null}
              </form>

              {/* Subsets: the workspace's tags. Click one to see just those people. */}
              {tags.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 flex items-center gap-1 text-xs font-medium text-muted-foreground">
                    <Tag className="size-3.5" /> Subsets
                  </span>
                  {tags.slice(0, 12).map((t) => {
                    const active = sp.tag === t.tag;
                    return (
                      <Link
                        key={t.tag}
                        href={active ? hubUrl({ q: sp.q, status }) : hubUrl({ q: sp.q, status, tag: t.tag })}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs transition-colors",
                          active ? "border-ink bg-secondary font-medium text-foreground" : "text-muted-foreground hover:border-primary/40 hover:text-foreground",
                        )}
                      >
                        {t.tag} <span className="tabular-nums">{t.contacts.toLocaleString()}</span>
                        {active ? <X className="size-3" /> : null}
                      </Link>
                    );
                  })}
                  {sp.tag ? (
                    <form action={audienceFromTagAction}>
                      <input type="hidden" name="tag" value={sp.tag} />
                      <SubmitButton size="sm" variant="outline" pendingLabel="Creating…" className="ml-1 h-7 text-xs">
                        <Sparkles className="size-3.5" /> Turn “{sp.tag}” into an audience
                      </SubmitButton>
                    </form>
                  ) : null}
                </div>
              ) : null}

              {/* The people themselves. */}
              {browse && browse.data.length > 0 ? (
                <Card>
                  <CardContent className="p-0">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Email</TableHead>
                          <TableHead>Name</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Stage</TableHead>
                          <TableHead>Tags</TableHead>
                          <TableHead className="text-right">Added</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {browse.data.map((c) => (
                          <TableRow key={c.id}>
                            <TableCell>
                              {/* Straight into their CRM profile — the relationship, not a peek. */}
                              <Link href={`/contacts/${c.id}`} className="font-medium hover:underline">
                                {c.email}
                              </Link>
                            </TableCell>
                            <TableCell className="text-muted-foreground">{c.name ?? "—"}</TableCell>
                            <TableCell><ContactStatusBadge status={c.status} /></TableCell>
                            <TableCell>
                              <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[12.5px] font-medium", STAGE_META[c.stage].badge)}>
                                <span className={cn("size-1.5 rounded-full", STAGE_META[c.stage].dot)} /> {STAGE_META[c.stage].label}
                              </span>
                            </TableCell>
                            <TableCell>
                              {c.tags.length ? (
                                <span className="flex flex-wrap gap-1">
                                  {c.tags.map((t) => (
                                    <Badge key={t} variant="secondary" className="font-mono text-[12px]">{t}</Badge>
                                  ))}
                                </span>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </TableCell>
                            <TableCell className="whitespace-nowrap text-right text-xs text-muted-foreground">
                              {relativeTime(c.created_at)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              ) : (
                <EmptyState
                  icon={<Search className="size-6" />}
                  title="Nobody matches"
                  description="Try a different search, another status, or clear the tag filter."
                />
              )}

              {/* Paging. */}
              {pages > 1 ? (
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                  <span>
                    {((page - 1) * PAGE_SIZE + 1).toLocaleString()}–{Math.min(page * PAGE_SIZE, totalPeople).toLocaleString()} of {totalPeople.toLocaleString()}
                  </span>
                  <span className="flex gap-1">
                    {page > 1 ? (
                      <Link href={hubUrl({ q: sp.q, tag: sp.tag, status, stage, page: String(page - 1) })} className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 hover:bg-accent">
                        <ChevronLeft className="size-3.5" /> Prev
                      </Link>
                    ) : null}
                    {page < pages ? (
                      <Link href={hubUrl({ q: sp.q, tag: sp.tag, status, stage, page: String(page + 1) })} className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 hover:bg-accent">
                        Next <ChevronRight className="size-3.5" />
                      </Link>
                    ) : null}
                  </span>
                </div>
              ) : null}
                </>
              )}
            </>
          )}
        </Reveal>
      ) : (
        <Reveal className="space-y-4" delay={0.05}>
          {lists.length === 0 ? (
            // Nothing yet. The empty state ASKS, and choosing replaces it with the
            // form — rather than unfolding one underneath a card that just said
            // there's nothing here.
            sp.create === "1" ? (
              <FocusedTask
                title="Create your first audience"
                description="Name it, and choose who starts in it — nobody yet, or everyone carrying a tag."
                backHref={hubUrl({ tab: "audiences" })}
                backLabel="Back to audiences"
              >
                <NewAudienceForm tags={tags} />
              </FocusedTask>
            ) : (
              <EmptyState
                icon={<ListChecks className="size-6" />}
                title="A campaign needs somebody to send to"
                description="An audience is a named group of your people — “Newsletter subscribers”, “Customers” — and it is what a campaign addresses. Start one empty, or from everyone already carrying a tag. Unsubscribes and bounces leave it on their own."
                action={
                  <Link
                    href={hubUrl({ tab: "audiences", create: "1" })}
                    className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                  >
                    <Plus className="size-4" /> Create your first audience
                  </Link>
                }
              />
            )
          ) : (
            <>
              <NewAudience tags={tags} defaultOpen={sp.create === "1"} />
              <Card>
                <CardContent className="p-0">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Name</TableHead>
                        <TableHead>People</TableHead>
                        <TableHead>Created</TableHead>
                        <TableHead className="text-right" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {lists.map((l) => (
                        <TableRow key={l.id}>
                          <TableCell>
                            <Link href={`/lists/${l.id}`} className="font-medium hover:underline">{l.name}</Link>
                            {l.description ? <span className="ml-2 text-xs text-muted-foreground">{l.description}</span> : null}
                          </TableCell>
                          <TableCell className="tabular-nums">{l.contacts.toLocaleString()}</TableCell>
                          <TableCell className="whitespace-nowrap text-xs text-muted-foreground">{relativeTime(l.created_at)}</TableCell>
                          <TableCell className="text-right">
                            <ActionForm action={deleteList} className="inline">
                              <input type="hidden" name="id" value={l.id} />
                              <Button type="submit" variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive" aria-label={`Delete ${l.name}`}>
                                <Trash2 className="size-4" />
                              </Button>
                            </ActionForm>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
              <p className="text-xs text-muted-foreground">
                A person can be in several audiences — marketing plans are sized by total memberships across them.
              </p>
            </>
          )}
        </Reveal>
      )}
    </>
  );
}
