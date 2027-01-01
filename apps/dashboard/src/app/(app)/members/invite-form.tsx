"use client";

import { ActionForm } from "@/components/app/action-form";
import { useRouter } from "next/navigation";
import { useActionState, useEffect } from "react";
import { Link2, Loader2, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { type InviteState, inviteMember, newInviteLink, revokeInvite } from "./actions";
import { CopyButton } from "@/components/app/copy-button";
import { useRevealClose } from "@/components/app/reveal-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { keepTyped } from "@/lib/keep-typed";

export function InviteForm({ customRoles = [] }: { customRoles?: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<InviteState | null, FormData>(inviteMember, null);
  const closeReveal = useRevealClose();
  const router = useRouter();

  if (state?.invited) {
    const { email, link, emailed } = state.invited;
    return (
      <div className="space-y-3" role="status">
        <p className="text-sm">
          {emailed ? (
            <>We emailed <span className="font-medium">{email}</span> an invitation. You can share the link too.</>
          ) : (
            <>Send <span className="font-medium">{email}</span> this link. We can&apos;t email that inbox ourselves yet.</>
          )}
        </p>
        <InviteLink link={link} />
        <p className="text-xs text-muted-foreground">It works for seven days, for that address only.</p>
        <Button type="button" variant="outline" size="sm" onClick={() => {
            closeReveal();
            router.refresh();
          }}>Done</Button>
      </div>
    );
  }

  return (
    <form {...keepTyped} action={action} className="space-y-3">
      <div className="grid gap-2">
        <Input name="email" type="email" placeholder="teammate@company.com" aria-label="Email address" required />
        <Select name="role" defaultValue="member" aria-label="Role">
          <option value="member">Member</option>
          <option value="admin">Admin</option>
          {customRoles.length > 0 ? (
            <optgroup label="Custom roles">
              {customRoles.map((r) => (
                <option key={r.id} value={`custom:${r.id}`}>
                  {r.name}
                </option>
              ))}
            </optgroup>
          ) : null}
        </Select>
      </div>
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? <Loader2 className="size-4 animate-spin" /> : <UserPlus className="size-4" />}
        Invite
      </Button>
      {state?.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}

/** The link itself, on one line, with the copy button doing the work. */
function InviteLink({ link }: { link: string }) {
  return (
    <div className="flex items-center gap-2 rounded-xl bg-background py-1.5 pl-3 pr-1.5 ring-1 ring-ink/[0.08]">
      <code className="min-w-0 flex-1 truncate text-xs">{link}</code>
      <CopyButton value={link} className="shrink-0 max-md:size-11 max-md:justify-center" />
    </div>
  );
}

/** For an invitation that is still open: makes a new link and shows it in place. */
export function NewInviteLink({ id }: { id: string }) {
  const [state, action, pending] = useActionState<InviteState | null, FormData>(newInviteLink, null);
  useEffect(() => {
    if (state?.error) toast.error(state.error);
  }, [state]);
  if (state?.invited) return <div className="w-72 max-w-full"><InviteLink link={state.invited.link} /></div>;
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="ghost" size="sm" disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />} New link
      </Button>
    </form>
  );
}

export function RevokeInvite({ id, email }: { id: string; email: string }) {
  return (
    <ActionForm
      action={revokeInvite}
      confirm={{ title: `Take back the invitation to ${email}?`, body: "Their link stops working.", action: "Take it back" }}
    >
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive">
        <X className="size-4" /> Revoke
      </Button>
    </ActionForm>
  );
}
