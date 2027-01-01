import { ShieldCheck, Trash2 } from "lucide-react";
import { ActionForm } from "@/components/app/action-form";
import { ConnectionError as ConnectionErrorCard } from "@/components/app/connection-error";
import { EmptyState } from "@/components/app/empty-state";
import { Reveal } from "@/components/app/motion";
import { InlineReveal } from "@/components/app/reveal-panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ApiError, ConnectionError, api } from "@/lib/rootmail";
import type { RolesResult } from "@/lib/types";
import { PERMISSION_NAME } from "@/lib/team";
import { RoleForm } from "../roles/role-form";
import { deleteRole } from "../roles/actions";

/**
 * The Roles tab of the Team hub — roles are HOW teammates get their access, so
 * they live with the team, not as a distant standalone section. Headerless: the
 * hub owns the PageHeader; this renders the body (locked / empty / list).
 */
export async function RolesSection() {
  let result: RolesResult | null = null;
  let failed: string | null = null;
  let errStatus: number | undefined;
  try {
    result = await api.listRoles();
  } catch (err) {
    if (err instanceof ConnectionError || err instanceof ApiError) {
      failed = err.message;
      errStatus = err instanceof ApiError ? err.status : undefined;
    } else failed = "An unexpected error occurred.";
  }

  if (failed || !result) {
    return <ConnectionErrorCard message={failed ?? "No data."} status={errStatus} />;
  }

  const empty = result.data.length === 0;
  // The create form lives inside the reveal — never shown next to the list.
  const form = (
    <div className="mt-4 w-full max-w-xl rounded-2xl bg-ink/[0.035] p-4">
      <p className="mb-3 text-sm font-medium">New custom role</p>
      <RoleForm permissions={result.permissions} />
    </div>
  );

  if (empty) {
    return (
      <Reveal className="space-y-6">
        <EmptyState
          icon={<ShieldCheck className="size-6" />}
          title="Roles for finer access"
          description="Owner, admin and member cover most teams. Make a custom role for anything finer, like a marketer who can send campaigns but never open billing."
        />
        <InlineReveal triggerLabel="Create your first role" defaultOpen>
          {form}
        </InlineReveal>
      </Reveal>
    );
  }

  return (
    <Reveal className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 basis-60 text-sm text-muted-foreground">
          Give someone one of these when you invite them, or with Change role on the People tab.
        </p>
        <InlineReveal triggerLabel="New role">{form}</InlineReveal>
      </div>
      <Card>
        <CardContent className="space-y-3 p-4">
          {result.data.map((r) => (
            <div key={r.id} className="flex items-start justify-between gap-3 rounded-2xl bg-ink/[0.035] p-4">
              <div className="min-w-0">
                <p className="font-medium">{r.name}</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {r.permissions.map((p) => (
                    <Badge key={p} variant="secondary">
                      {PERMISSION_NAME[p] ?? p}
                    </Badge>
                  ))}
                </div>
              </div>
              <ActionForm
                action={deleteRole}
                confirm={{
                  title: `Delete the ${r.name} role?`,
                  body: "Anyone who has it goes back to what a member can do.",
                  action: "Delete",
                }}
              >
                <input type="hidden" name="id" value={r.id} />
                <Button
                  type="submit"
                  variant="ghost"
                  size="sm"
                  aria-label={`Delete the ${r.name} role`}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-4" />
                </Button>
              </ActionForm>
            </div>
          ))}
        </CardContent>
      </Card>
    </Reveal>
  );
}
