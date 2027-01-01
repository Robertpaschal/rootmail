import assert from "node:assert/strict";
import { test } from "node:test";
import { missingPlaceholders, render } from "@rootmail/core";
import { certainVariables, fillTemplate, missingVariables, usedVariables } from "./sample-vars";

const city = "Welcome to {{#if city}}{{city}}{{else}}town{{/if}}, {{first_name}}!";

test("the preview takes the same branch a send does, and sees the same gaps", () => {
  for (const vars of [{ first_name: "Ada" }, { first_name: "Ada", city: "Leeds" }, { city: "" }]) {
    assert.deepEqual(missingVariables(city, vars), missingPlaceholders({ subject: city }, vars), JSON.stringify(vars));
  }
  for (const vars of [{ first_name: "Ada" }, { first_name: "Ada", city: "Leeds" }]) {
    assert.equal(fillTemplate(city, vars), render({ subject: city, html: "", variables: vars }).subject);
  }
});

test("one inside another, and unless", () => {
  const s = "{{#if a}}A{{#if b}}B{{else}}-{{/if}}{{else}}none{{/if}}{{#unless c}}!{{/unless}}";
  for (const vars of [{}, { a: 1 }, { a: 1, b: 1 }, { c: 1 }]) {
    assert.equal(fillTemplate(s, vars), render({ subject: s, html: "", variables: vars }).subject);
  }
});

test("else is not a placeholder, and links Rootmail fills in are never asked for", () => {
  assert.deepEqual(usedVariables(city), ["city", "first_name"]);
  const known = certainVariables({ email: "ada@x.example", name: "Ada", real: true });
  assert.deepEqual(missingVariables("{{unsubscribe_url}} {{view_in_browser_url}}", known), []);
});
