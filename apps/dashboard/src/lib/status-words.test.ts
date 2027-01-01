import assert from "node:assert/strict";
import { test } from "node:test";
import { MESSAGE_STATUSES } from "@rootmail/core/constants";
import { statusWord } from "./status-words";

test("every status a message can have reads as words, never as the stored value", () => {
  for (const s of MESSAGE_STATUSES) {
    assert.match(statusWord(s), /^[A-Z]/);
    assert.doesNotMatch(statusWord(s), /_|^(Complained|Suppressed)$/);
  }
});
