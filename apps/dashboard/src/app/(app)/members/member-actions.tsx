"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { askConfirm } from "@/components/app/ask-dialog";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { changeRole, removeMember } from "./actions";

/** Change what a teammate can do, or take them off the team. */
export function MemberActions({
  id,
  email,
  role,
  customRoles,
}: {
  id: string;
  email: string;
  role: string;
  customRoles: { id: string; name: string }[];
}) {
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);

  const save = (form: FormData) =>
    start(async () => {
      const res = await changeRole(id, String(form.get("role") ?? ""));
      if (res.error) return void toast.error(res.error);
      toast.success(`Role changed for ${email}.`);
      setEditing(false);
    });

  const remove = async () => {
    const sure = await askConfirm({
      title: `Remove ${email}?`,
      body: "They can't open this account any more. What they made stays.",
      action: "Remove",
      danger: true,
    });
    if (!sure) return;
    start(async () => {
      const res = await removeMember(id);
      if (res.error) toast.error(res.error);
      else toast.success(`${email} was removed.`);
    });
  };

  if (editing) {
    return (
      <form action={save} className="flex flex-wrap items-center justify-end gap-2 max-md:justify-start">
        <div className="w-40">
          <Select name="role" defaultValue={role === "admin" ? "admin" : "member"} aria-label={`Role for ${email}`} className="h-10">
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
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? <Loader2 className="size-4 animate-spin" /> : null} Save
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
          Cancel
        </Button>
      </form>
    );
  }

  return (
    <div className="flex items-center justify-end gap-1 max-md:-ml-3 max-md:justify-start">
      <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setEditing(true)}>
        Change role
      </Button>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={pending}
        className="text-muted-foreground hover:text-destructive"
        onClick={() => void remove()}
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : null} Remove
      </Button>
    </div>
  );
}
