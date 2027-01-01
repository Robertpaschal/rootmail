import assert from "node:assert/strict";
import { it } from "node:test";
import { messageStations } from "@rootmail/design";

const sent = (status: string, sentAt?: string) =>
  messageStations({ status, sentAt }).find((s) => s.label === "Sent")!;

it("never says Sent before the mail has left", () => {
  assert.equal(sent("queued").state, "unknown");
  assert.equal(sent("sending").state, "unknown");
  assert.equal(sent("queued", "2026-06-01T10:00:00Z").at, undefined);
  assert.equal(sent("sent").state, "witnessed");
  assert.equal(sent("delivered").state, "witnessed");
});
