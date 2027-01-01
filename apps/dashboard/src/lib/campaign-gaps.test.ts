import assert from "node:assert/strict";
import { test } from "node:test";
import { campaignGaps } from "./campaign-gaps";

test("a placeholder nobody has is named, and so is one only some are missing", () => {
  assert.deepEqual(campaignGaps([{ missing: [] }, {}], 2), []);
  const [all] = campaignGaps([{ missing: ["city"] }, { missing: ["city"] }], 2);
  assert.match(all!.what, /\{\{city\}\} in it, and nobody/);
  const [one] = campaignGaps([{ missing: ["first_name"] }, { missing: [] }], 2);
  assert.match(one!.what, /^1 person has nothing for \{\{first_name\}\}.*\{\{#if first_name\}\}/);
});

test("when only the first people were looked at, it says so", () => {
  assert.match(campaignGaps([{ missing: ["city"] }], 900)[0]!.what, /^1 of the first 1 people have nothing/);
});
