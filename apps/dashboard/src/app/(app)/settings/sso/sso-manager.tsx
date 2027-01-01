"use client";

import { useActionState, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Copy, KeyRound, Loader2, Pencil, Trash2 } from "lucide-react";
import { Reveal } from "@/components/app/motion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SsoConnection } from "@/lib/types";
import { deleteSsoConnection, disableScim, enableScim, saveSsoConnection, type SsoState } from "./actions";
import { askConfirm } from "@/components/app/ask-dialog";
import { keepTyped } from "@/lib/keep-typed";

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-md border bg-muted px-2 py-1.5 font-mono text-xs">
          {value}
        </code>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`Copy ${label}`}
          onClick={() => {
            void navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <Check className="size-4 text-brass-text" /> : <Copy className="size-4" />}
        </Button>
      </div>
    </div>
  );
}

export function SsoManager({ connection }: { connection: SsoConnection | null }) {
  const [editing, setEditing] = useState(connection === null);
  const [state, action] = useActionState<SsoState, FormData>(saveSsoConnection, {});
  const [removing, startRemove] = useTransition();
  const [removeError, setRemoveError] = useState<string | null>(null);

  // A fresh save drops back to the view.
  if (state.ok && editing) setEditing(false);

  return (
    <div className="space-y-6">
      {connection ? (
        <Reveal>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Service provider details</CardTitle>
              <CardDescription>
                Paste these into your identity provider (Okta, Entra ID, Google Workspace, …) when you
                create the rootmail SAML app.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <CopyRow label="SP entity ID (audience)" value={connection.sp_entity_id} />
              <CopyRow label="ACS / reply URL" value={connection.acs_url} />
              <CopyRow label="SP metadata URL" value={connection.metadata_url} />
            </CardContent>
          </Card>
        </Reveal>
      ) : null}

      {connection ? (
        <Reveal delay={0.06}>
          <ScimCard connection={connection} />
        </Reveal>
      ) : null}

      <Reveal delay={connection ? 0.12 : 0}>
      <Card>
        <CardHeader className="flex-row items-start justify-between space-y-0">
          <div>
            <CardTitle className="text-base">Identity provider</CardTitle>
            <CardDescription>
              {connection
                ? "The SAML identity provider members sign in through."
                : "Connect your SAML identity provider to enable single sign-on."}
            </CardDescription>
          </div>
          {connection && !editing ? (
            <Badge variant={connection.active ? "on" : "muted"}>
              {connection.active ? "active" : "disabled"}
            </Badge>
          ) : null}
        </CardHeader>
        <CardContent>
          <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={connection && !editing ? "view" : "edit"}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
          >
          {connection && !editing ? (
            <div className="space-y-4">
              <dl className="grid gap-4 sm:grid-cols-2">
                <Field label="Email domain" value={connection.email_domain} />
                <Field label="Default role" value={connection.default_role} />
                <Field label="IdP entity ID" value={connection.idp_entity_id} mono />
                <Field label="IdP sign-in URL" value={connection.idp_sso_url} mono />
                <Field
                  label="Enforcement"
                  value={connection.enforced ? "Password login blocked for this domain" : "Optional"}
                />
              </dl>
              <div className="flex items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
                  <Pencil className="size-4" /> Edit
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={removing}
                  className="text-muted-foreground hover:text-destructive"
                  onClick={async () => {
                    if (!(await askConfirm({ title: "Remove single sign-on?", body: "Your team signs in with a password again.", action: "Remove", danger: true }))) return;
                    setRemoveError(null);
                    startRemove(async () => {
                      const res = await deleteSsoConnection();
                      if (res.error) setRemoveError(res.error);
                      else setEditing(true);
                    });
                  }}
                >
                  {removing ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                  Remove
                </Button>
              </div>
              {removeError ? <p className="text-sm text-destructive">{removeError}</p> : null}
            </div>
          ) : (
            <form {...keepTyped} action={action} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="email_domain">Email domain</Label>
                  <Input
                    id="email_domain"
                    name="email_domain"
                    defaultValue={connection?.email_domain}
                    placeholder="acme.com"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="default_role">Default role for new members</Label>
                  <select
                    id="default_role"
                    name="default_role"
                    defaultValue={connection?.default_role ?? "member"}
                    className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  >
                    <option value="member">Member</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="idp_entity_id">IdP entity ID (issuer)</Label>
                <Input
                  id="idp_entity_id"
                  name="idp_entity_id"
                  defaultValue={connection?.idp_entity_id}
                  placeholder="http://www.okta.com/exk…"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="idp_sso_url">IdP sign-in URL</Label>
                <Input
                  id="idp_sso_url"
                  name="idp_sso_url"
                  type="url"
                  defaultValue={connection?.idp_sso_url}
                  placeholder="https://your-org.okta.com/app/…/sso/saml"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="idp_certificate">IdP x509 signing certificate</Label>
                <textarea
                  id="idp_certificate"
                  name="idp_certificate"
                  required={!connection}
                  rows={5}
                  placeholder={"-----BEGIN CERTIFICATE-----\n…\n-----END CERTIFICATE-----"}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                {connection ? (
                  <p className="text-xs text-muted-foreground">
                    Paste the certificate again to rotate it; leave blank to keep the current one.
                  </p>
                ) : null}
              </div>
              <div className="space-y-3 rounded-lg border p-3">
                <label className="flex items-start gap-2.5 text-sm">
                  <input
                    type="checkbox"
                    name="enforced"
                    defaultChecked={connection?.enforced}
                    className="mt-0.5 size-4"
                  />
                  <span>
                    <span className="font-medium">Require SSO</span>
                    <span className="block text-xs text-muted-foreground">
                      Block password login for {connection?.email_domain || "this domain"}. Everyone
                      signs in through your IdP.
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-2.5 text-sm">
                  <input
                    type="checkbox"
                    name="active"
                    defaultChecked={connection?.active ?? true}
                    className="mt-0.5 size-4"
                  />
                  <span>
                    <span className="font-medium">Active</span>
                    <span className="block text-xs text-muted-foreground">
                      Turn the connection off without deleting it.
                    </span>
                  </span>
                </label>
              </div>

              {state.error ? <p className="text-sm text-destructive">{state.error}</p> : null}
              <div className="flex items-center gap-2">
                <SaveButton />
                {connection ? (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
                    Cancel
                  </Button>
                ) : null}
              </div>
            </form>
          )}
          </motion.div>
          </AnimatePresence>
        </CardContent>
      </Card>
      </Reveal>
    </div>
  );
}

function ScimCard({ connection }: { connection: SsoConnection }) {
  const [enabled, setEnabled] = useState(connection.scim_enabled);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const generate = () =>
    start(async () => {
      setError(null);
      const res = await enableScim();
      if (res.error) setError(res.error);
      else {
        setToken(res.token ?? null);
        setEnabled(true);
      }
    });

  const disable = async () => {
    if (!(await askConfirm({ title: "Turn off user sync?", body: "Your identity provider stops adding and removing people here. The token stops working.", action: "Turn off", danger: true }))) return;
    start(async () => {
      setError(null);
      const res = await disableScim();
      if (res.error) setError(res.error);
      else {
        setToken(null);
        setEnabled(false);
      }
    });
  };

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between space-y-0">
        <div>
          <CardTitle className="text-base">Automatic provisioning (SCIM)</CardTitle>
          <CardDescription>
            Let your IdP create, update and deactivate members. Deprovisioned users lose access
            immediately.
          </CardDescription>
        </div>
        <Badge variant={enabled ? "on" : "muted"}>{enabled ? "on" : "off"}</Badge>
      </CardHeader>
      <CardContent className="space-y-3">
        {enabled ? <CopyRow label="SCIM base URL" value={connection.scim_base_url} /> : null}

        {token ? (
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="space-y-2 rounded-lg border border-acted/40 bg-acted-tint p-3"
          >
            <p className="text-xs font-medium text-acted">
              Copy this bearer token now. It&apos;s shown only once. Paste it into your IdP&apos;s
              SCIM configuration.
            </p>
            <CopyRow label="SCIM token" value={token} />
          </motion.div>
        ) : null}

        {error ? <p className="text-sm text-destructive">{error}</p> : null}

        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" disabled={pending} onClick={generate}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
            {enabled ? "Regenerate token" : "Enable SCIM"}
          </Button>
          {enabled ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={pending}
              className="text-muted-foreground hover:text-destructive"
              onClick={disable}
            >
              Disable
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className={mono ? "mt-0.5 truncate font-mono text-xs" : "mt-0.5 text-sm capitalize"}>{value}</dd>
    </div>
  );
}

function SaveButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" size="sm" disabled={pending}>
      {pending ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
      Save connection
    </Button>
  );
}
