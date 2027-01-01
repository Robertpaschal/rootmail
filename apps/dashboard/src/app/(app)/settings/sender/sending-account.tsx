"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ChevronDown, Loader2, RefreshCw, Server } from "lucide-react";
import { checkSendingProvider, connectSendingProvider, disconnectSendingProvider, type ProviderState } from "./actions";
import { SettingsItem, StateBadge } from "../setting-item";
import { CopyButton } from "@/components/app/copy-button";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { sendingProviderLabel } from "@/lib/provider-copy";
import { type OurSetup, ourSetupLimit } from "@/lib/our-setup";
import type { SendingProvider } from "@/lib/types";
import { keepTyped } from "@/lib/keep-typed";

/**
 * Which account your mail leaves from.
 *
 * The honest framing, and the reason this exists: if you already send email, you
 * already have a provider and a reputation you have earned. rootmail's value is
 * the layer above it — per-client domains, per-client reputation, suppression,
 * proof — not the delivery. Connecting your own account means your mail sends on
 * your credentials and your limits, and our provider's approval stops being
 * something you have to wait on.
 *
 * Credentials are checked against the live provider before they are saved, so an
 * error here is a real answer from AWS or Mailgun. It is shown verbatim: "that
 * AWS account is still in the SES sandbox" is actionable, "couldn't connect" is
 * not.
 */
export function SendingAccount({ current, ours }: { current: SendingProvider | null; ours: OurSetup }) {
  const connected = Boolean(current?.id);
  // Bring-your-own-provider (beta). Only the API decides this; unflagged orgs
  // see exactly the card they saw before.
  const byo = current?.byo === true;
  const canUseRole = byo && Boolean(current?.assume_role);
  const [choice, setChoice] = useState<"ses" | "ses_role" | "mailgun" | "smtp">(
    !connected ? (canUseRole ? "ses_role" : "ses") : canUseRole && current?.credential_hint?.startsWith("role ") ? "ses_role" : (current?.provider ?? "ses"),
  );
  const [state, action, pending] = useActionState<ProviderState, FormData>(
    connectSendingProvider,
    {},
  );
  const [busy, setBusy] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // A connection that went through puts its form away.
  useEffect(() => {
    if (state.ok) setReplacing(false);
  }, [state]);
  const [disconnectError, setDisconnectError] = useState<string | null>(null);

  const value = connected ? (
    <span className="inline-flex items-center gap-2">
      <StateBadge tone={current?.status === "active" && !(byo && current?.last_error) ? "ok" : "warn"}>
        {sendingProviderLabel(current?.provider)}
      </StateBadge>
      <span className="text-xs text-muted-foreground">
        {current?.status === "active"
          ? "your account"
          : current?.status === "awaiting_feedback"
            ? "Amazon is confirming"
            : (current?.last_error ?? current?.status)}
      </span>
    </span>
  ) : (
    <span className="inline-flex items-center gap-2">
      <StateBadge tone="muted">Rootmail</StateBadge>
      <span className="text-xs text-muted-foreground">our setup</span>
    </span>
  );

  return (
    <SettingsItem
      label="Sending account"
      description={
        byo
          ? connected
            ? "Your provider carries it, unless you keep an address or a client on Rootmail's setup. The record, suppression list and proof are here for both."
            : `Rootmail's setup carries it. ${ourSetupLimit(ours) ?? ""} Connect your own provider to send without that, and use both if you like.`
          : connected
          ? "Your mail sends through your own provider, on your domains and your limits."
          : "Your mail sends through rootmail's account today. Connect your own and it sends from yours instead."
      }
      value={value}
      openLabel={connected ? "Change" : "Connect your own"}
    >
      <div className="space-y-4 pt-1">
        {/* Why anyone would do this, said once, plainly. */}
        {connected ? null : (
          <p className="rounded-lg bg-muted/60 p-3 text-xs leading-relaxed text-muted-foreground">
            <Server className="mr-1.5 inline size-3.5 align-[-2px]" />
            Connect Amazon SES, Mailgun or any mail server. It carries your email, and the record of it
            stays here if you ever change it.
          </p>
        )}

        {byo && connected ? <ByoDetails current={current!} /> : null}

        {connected ? (
          <div className="flex flex-wrap items-center gap-2">
            {replacing ? null : (
              <Button type="button" variant="outline" size="sm" onClick={() => setReplacing(true)}>
                Change the connection
              </Button>
            )}
            {leaving ? (
              <div className="w-full space-y-3 rounded-lg bg-acted-tint p-4 animate-in fade-in-0">
                <p className="text-sm font-medium">Stop sending through your account?</p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  Mail goes back to Rootmail&apos;s account and its limits. Clients set up in yours can&apos;t send
                  until their domains are verified here. Nothing in your account is removed.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      setDisconnectError(null);
                      const r = await disconnectSendingProvider();
                      setBusy(false);
                      if (r.error) setDisconnectError(r.error);
                      else setLeaving(false);
                    }}
                  >
                    {busy ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : null}
                    Yes, disconnect
                  </Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setLeaving(false)}>
                    Keep it
                  </Button>
                </div>
              </div>
            ) : (
              <Button type="button" variant="ghost" size="sm" onClick={() => setLeaving(true)}>
                Disconnect
              </Button>
            )}
            {disconnectError ? <p className="w-full text-sm text-stopped">{disconnectError}</p> : null}
          </div>
        ) : null}

        {connected && state.ok ? (
          <p className="flex items-center gap-1.5 text-sm text-foreground">
            <CheckCircle2 className="size-4" /> {current?.status === "active" ? "Connected." : "Saved. We sent nothing."}
          </p>
        ) : null}

        {connected && !replacing ? null : (
        <form {...keepTyped} action={action} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="provider">Provider</Label>
            <Select
              id="provider"
              name="provider"
              value={choice}
              onChange={(e) => setChoice(e.target.value as "ses" | "ses_role" | "mailgun" | "smtp")}
            >
              {/* Only when ops configured our assumer role (the API refuses it otherwise). */}
              {canUseRole ? <option value="ses_role">Amazon SES</option> : null}
              <option value="ses">{canUseRole ? "Amazon SES with access keys" : "Amazon SES"}</option>
              <option value="mailgun">Mailgun</option>
              {/* SMTP is bring-your-own only: the API refuses it for other orgs. */}
              {byo ? <option value="smtp">Mail server (SMTP)</option> : null}
            </Select>
          </div>

          {/* Both field sets stay MOUNTED — an unmounted field does not submit,
              and hiding is what keeps the other provider's values out of the
              payload without losing what someone typed while switching. */}
          <div className={cn("space-y-4", choice === "ses" ? "" : "hidden")}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="access_key_id">Access key ID</Label>
                <Input id="access_key_id" name="access_key_id" placeholder="AKIA…" autoComplete="off" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="region">Region</Label>
                <Input id="region" name="region" defaultValue="us-east-1" autoComplete="off" />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="secret_access_key">Secret access key</Label>
              <Input
                id="secret_access_key"
                name="secret_access_key"
                type="password"
                autoComplete="off"
              />
              <p className="text-xs text-muted-foreground">
                {byo ? (
                  "We check them before saving, and store them encrypted."
                ) : (
                  <>
                    Needs <code className="font-mono">ses:SendEmail</code> and{" "}
                    <code className="font-mono">ses:GetAccount</code>. We check them before saving, and store
                    them encrypted.
                  </>
                )}
              </p>
            </div>
            {byo ? (
              <>
                {current?.permissions_policy || current?.assume_role ? (
                  <Disclosure label="Permissions these keys need">
                    <Snippet text={JSON.stringify(current?.permissions_policy ?? current?.assume_role?.permissions_policy, null, 2)} />
                  </Disclosure>
                ) : null}
                <OwnEvents prefix="" />
              </>
            ) : null}
          </div>

          <div className={cn("space-y-4", choice === "mailgun" ? "" : "hidden")}>
            <div className="space-y-2">
              <Label htmlFor="api_key">API key</Label>
              <Input id="api_key" name="api_key" type="password" autoComplete="off" />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="domain">Sending domain</Label>
                <Input id="domain" name="domain" placeholder="mg.yourcompany.com" autoComplete="off" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="mg_region">Region</Label>
                <Select id="mg_region" name="mg_region" defaultValue="us">
                  <option value="us">US</option>
                  <option value="eu">EU</option>
                </Select>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              The domain must already be verified at Mailgun.
            </p>
            {byo ? (
              <>
                <p className="text-xs text-muted-foreground">
                  We have that domain report bounces, complaints, opens and clicks back to us. Addresses you
                  already listen on stay as they are.
                </p>
                <Disclosure label="Using a key that can only send">
                  <div className="space-y-2">
                    <Label htmlFor="webhook_signing_key">Webhook signing key</Label>
                    <Input id="webhook_signing_key" name="webhook_signing_key" type="password" autoComplete="off" />
                    <p className="text-xs text-muted-foreground">
                      Mailgun → Settings → Webhooks. A full key reads it for you.
                    </p>
                  </div>
                </Disclosure>
              </>
            ) : null}
          </div>

          {canUseRole ? (
            <div className={cn("space-y-4", choice === "ses_role" ? "" : "hidden")}>
              <RoleSetup setup={current!.assume_role!} />
              <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
                <div className="space-y-2">
                  <Label htmlFor="role_arn">Role ARN</Label>
                  <Input id="role_arn" name="role_arn" placeholder="arn:aws:iam::123456789012:role/rootmail-sender" autoComplete="off" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="role_region">Region</Label>
                  <Input id="role_region" name="role_region" defaultValue="us-east-1" autoComplete="off" />
                </div>
              </div>
              <OwnEvents prefix="role_" />
            </div>
          ) : null}

          {byo ? (
            <div className={cn("space-y-4", choice === "smtp" ? "" : "hidden")}>
              <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
                <div className="space-y-2">
                  <Label htmlFor="smtp_host">Server hostname</Label>
                  <Input id="smtp_host" name="smtp_host" placeholder="smtp.yourcompany.com" autoComplete="off" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="smtp_port">Port</Label>
                  <Select id="smtp_port" name="smtp_port" defaultValue="587">
                    <option value="587">587 (STARTTLS)</option>
                    <option value="465">465 (TLS)</option>
                    <option value="2525">2525 (STARTTLS)</option>
                  </Select>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                We recommend 587 or 465. The connection must be encrypted: TLS on 465, STARTTLS on
                587 and 2525. Port 25 isn&apos;t supported.
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="smtp_username">Username</Label>
                  <Input id="smtp_username" name="smtp_username" autoComplete="off" />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="smtp_password">Password</Label>
                  <Input id="smtp_password" name="smtp_password" type="password" autoComplete="off" />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="smtp_sending_domains">Domains this server sends for</Label>
                <Input id="smtp_sending_domains" name="smtp_sending_domains" placeholder="yourcompany.com, mail.yourcompany.com" autoComplete="off" />
                <p className="text-xs text-muted-foreground">
                  Your From address must be on one of these. Your server signs DKIM, as it does today.
                </p>
              </div>
              <p className="rounded-lg border p-3 text-xs leading-relaxed text-muted-foreground">
                <span className="font-medium text-foreground">Limitation:</span> SMTP has no event feed,
                so bounces go back to your own mailbox, not to Rootmail, and we can&apos;t add them to
                your suppression list automatically. Unsubscribes are still suppressed. Because of
                that, an SMTP connection sends up to 500 transactional and 500 marketing emails a day. We log in to check the
                details before saving; we don&apos;t send a test message.
              </p>
            </div>
          ) : null}

          {state.error ? (
            <p className="text-sm text-stopped" role="alert">
              {state.error}
            </p>
          ) : null}
          <button type="submit" disabled={pending} className={cn(buttonVariants({ size: "sm" }))}>
            {pending ? <Loader2 className="mr-1.5 size-4 animate-spin" /> : null}
            {pending ? "Checking with the provider…" : connected ? "Replace connection" : "Connect"}
          </button>
        </form>
        )}
      </div>
    </SettingsItem>
  );
}

/** What a BYO tenant needs to see once connected. Never a secret — only its hint. */
function ByoDetails({ current }: { current: SendingProvider }) {
  const router = useRouter();
  const waiting = current.status === "awaiting_feedback";
  const clients = current.clients;
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  // Amazon confirms within seconds of connecting. Show it when it happens.
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(t);
  }, [waiting, router]);

  const again = (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={checking}
      onClick={async () => {
        setChecking(true);
        setCheckError(null);
        const r = await checkSendingProvider();
        setChecking(false);
        if (r.error) setCheckError(r.error);
        else router.refresh();
      }}
    >
      {checking ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
      Check again
    </Button>
  );

  return (
    <div className="space-y-3 text-sm">
      {current.last_error ? (
        <p className="rounded-lg bg-stopped-tint p-3 text-stopped" role="alert">
          Your provider refused the last attempt: {current.last_error}
        </p>
      ) : null}

      {waiting ? (
        <div className="space-y-3 rounded-lg bg-acted-tint p-4">
          <p className="font-medium">Amazon is confirming that bounces reach us.</p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Sending starts as soon as it does, usually within a minute. If your SNS topic has its own
            rules, subscribe this address to it.
          </p>
          {current.webhook_url ? <Snippet text={current.webhook_url} /> : null}
          {again}
        </div>
      ) : null}

      {clients?.missing_permissions.length ? (
        <div className="space-y-3 rounded-lg bg-acted-tint p-4">
          <p className="font-medium">Your clients share one reputation at Amazon.</p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Mail is going out. To keep clients apart, so a bad list only stops the client who sent it, your
            AWS account has to allow{" "}
            {clients.missing_permissions.map((m, i) => (
              <span key={m}>
                {i ? ", " : ""}
                <code className="font-mono text-foreground">{m}</code>
              </span>
            ))}
            .{current.assume_role?.permissions_command && current.credential_hint?.startsWith("role ") ? " Paste this in AWS CloudShell, then check again." : ""}
          </p>
          <Snippet
            text={
              current.assume_role?.permissions_command && current.credential_hint?.startsWith("role ")
                ? current.assume_role.permissions_command
                : JSON.stringify(current.permissions_policy, null, 2)
            }
          />
          {again}
        </div>
      ) : clients?.separate && !waiting ? (
        <p className="rounded-lg bg-muted/60 p-3 text-xs leading-relaxed text-muted-foreground">
          <span className="font-medium text-foreground">Your clients are kept apart at Amazon.</span> Each one
          has its own reputation, suppression list and stop, so one bad list can&apos;t stop the rest.
        </p>
      ) : null}

      {clients?.sandbox ? (
        <div className="space-y-3 rounded-lg bg-acted-tint p-4">
          <p className="font-medium">This AWS account is still in Amazon&apos;s sandbox.</p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            It only reaches addresses it has verified. Ask for production access in the SES console, then
            check again.
          </p>
          {clients.missing_permissions.length || waiting ? null : again}
        </div>
      ) : null}
      {checkError ? <p className="text-stopped" role="alert">{checkError}</p> : null}

      <dl className="space-y-2">
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-muted-foreground">{current.provider === "smtp" ? "Sends as" : "Verified there"}</dt>
          <dd className="min-w-0 break-words">{current.sending_domains?.length ? current.sending_domains.join(", ") : "nothing yet"}</dd>
        </div>
        {current.credential_hint ? (
          <div className="flex flex-wrap gap-x-2">
            <dt className="text-muted-foreground">{current.credential_hint.startsWith("role ") ? "Role" : "Secret saved"}</dt>
            <dd className="min-w-0 break-all font-mono text-xs leading-5">{current.credential_hint.replace(/^role /, "")}</dd>
          </div>
        ) : null}
        {current.feedback?.kind === "none" ? (
          <div className="space-y-1">
            <dt className="text-muted-foreground">Bounces and complaints</dt>
            <dd className="text-xs">No feedback loop. {current.feedback.note}</dd>
          </div>
        ) : null}
        {current.webhook_url && current.provider === "mailgun" && current.feedback?.automatic === false ? (
          <div className="space-y-2">
            <dt className="text-muted-foreground">
              This key can&apos;t set webhooks. In Mailgun, point delivered, permanent failure, spam complaint,
              unsubscribe, opened and clicked at
            </dt>
            <dd className="space-y-2"><Snippet text={current.webhook_url} />{again}</dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}

/** Text to copy. Long values scroll inside it, never the page. */
function Snippet({ text }: { text: string }) {
  return (
    <div className="flex min-w-0 items-start rounded-lg bg-well">
      <pre className="max-h-56 min-w-0 flex-1 overflow-auto p-3 font-mono text-xs leading-relaxed">{text}</pre>
      <CopyButton value={text} className="m-1.5 shrink-0" />
    </div>
  );
}

function Disclosure({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <details className="group">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
        {label}
        <ChevronDown className="size-3.5 transition-transform group-open:rotate-180" />
      </summary>
      <div className="mt-3 space-y-3">{children}</div>
    </details>
  );
}

/** For platforms that already run SES events. Everyone else gets ours, made for them. */
function OwnEvents({ prefix }: { prefix: "" | "role_" }) {
  return (
    <Disclosure label="Use a topic or configuration set you already have">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${prefix}sns_topic_arn`}>SNS topic</Label>
          <Input id={`${prefix}sns_topic_arn`} name={`${prefix}sns_topic_arn`} placeholder="arn:aws:sns:us-east-1:123456789012:ses-feedback" autoComplete="off" />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${prefix}configuration_set`}>Configuration set</Label>
          <Input id={`${prefix}configuration_set`} name={`${prefix}configuration_set`} autoComplete="off" />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Left empty, we make both in your account.</p>
    </Disclosure>
  );
}

/** One paste makes the role; the policies are there for anyone who'd rather read or click. */
function RoleSetup({ setup }: { setup: NonNullable<SendingProvider["assume_role"]> }) {
  return (
    <div className="space-y-3">
      {setup.setup_command ? (
        <>
          <p className="text-sm">
            Paste this in{" "}
            <a
              href="https://console.aws.amazon.com/cloudshell/home"
              target="_blank"
              rel="noreferrer"
              className="font-medium underline underline-offset-4"
            >
              AWS CloudShell
            </a>
            . It makes a role only Rootmail can use and prints its ARN.
          </p>
          <Snippet text={setup.setup_command} />
        </>
      ) : null}
      <p className="text-xs text-muted-foreground">
        No keys are stored. We borrow the role for 15 minutes at a time, and you can delete it whenever you like.
      </p>
      <Disclosure label="Make the role by hand">
        <p className="text-xs text-muted-foreground">
          External ID <code className="font-mono text-foreground">{setup.external_id}</code>
        </p>
        <p className="text-xs font-medium">Trust policy</p>
        <Snippet text={JSON.stringify(setup.trust_policy, null, 2)} />
        <p className="text-xs font-medium">Permissions policy</p>
        <Snippet text={JSON.stringify(setup.permissions_policy, null, 2)} />
      </Disclosure>
    </div>
  );
}
