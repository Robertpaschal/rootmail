import type { RootMail } from "../client";
import type { ImportResult } from "../types";

export class Imports {
  constructor(private readonly client: RootMail) {}

  /** Bulk-import a suppression list from a previous provider's export. Reasons are
   * normalized (bounce/spam/unsubscribe → bounce/complaint/unsubscribe). */
  suppressions(params: { entries: { email: string; reason?: string }[]; source?: string }): Promise<ImportResult> {
    return this.client.request({ method: "POST", path: "/v1/imports/suppressions", body: params });
  }

  /**
   * Bulk-import contacts (optionally onto a list), up to 25,000 at a time. Does NOT
   * fire sequence triggers. A row whose `status` says they left or bounced goes on
   * the do-not-send list instead.
   */
  contacts(params: {
    entries: {
      email: string;
      name?: string;
      first_name?: string;
      last_name?: string;
      tags?: string[];
      metadata?: Record<string, unknown>;
      status?: string;
    }[];
    listId?: string;
    /** You confirm everyone here gave you permission to email them. Refused without it. */
    permissionConfirmed: true;
  }): Promise<ImportResult> {
    return this.client.request({
      method: "POST",
      path: "/v1/imports/contacts",
      body: { entries: params.entries, list_id: params.listId, permission_confirmed: params.permissionConfirmed },
    });
  }
}
