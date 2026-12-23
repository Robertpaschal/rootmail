import type { Metadata } from "next";
import { History } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { adminApi } from "@/lib/admin-api";
import type { StaffAuditEntry } from "@/lib/types";
import { StaffManager } from "./staff-manager";

export const metadata: Metadata = { title: "Staff" };

export default async function StaffPage() {
  const [me, staffList, audit] = await Promise.all([
    adminApi.me(),
    adminApi.listStaff(),
    adminApi.listStaffAudit().catch(() => ({ data: [] as StaffAuditEntry[] })),
  ]);
  const canManage = me.permissions.includes("staff.manage");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Staff"
        description={
          canManage
            ? "The team with access to this console. Add people, set roles, deactivate and reset passwords."
            : "The team with access to this console. A superadmin makes changes here."
        }
        badges={canManage ? null : <span className="rounded-full bg-foreground/[0.08] px-2.5 py-1 text-xs font-medium text-muted-foreground">Read only</span>}
      />

      <StaffManager staff={staffList.data} canManage={canManage} currentId={me.staff.id} />

      <Card>
        <CardHeader>
          <CardTitle>Recent staff activity</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {audit.data.length === 0 ? (
            <EmptyState
              icon={History}
              title="Every staff action, logged"
              description="Sign-ins, role changes, deactivations and password resets are logged here, append-only."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Action</TableHead>
                  <TableHead>By</TableHead>
                  <TableHead>Target</TableHead>
                  <TableHead className="text-right">When</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {audit.data.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell className="font-mono text-xs">{e.action}</TableCell>
                    <TableCell className="text-muted-foreground">{e.actor_email ?? "system"}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {typeof e.metadata?.email === "string" ? e.metadata.email : (e.target_id ?? "none")}
                    </TableCell>
                    <TableCell className="text-right text-xs text-muted-foreground">
                      {new Date(e.created_at).toLocaleString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
