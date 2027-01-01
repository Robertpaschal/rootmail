import assert from "node:assert/strict";
import { test } from "node:test";
import { appendBrandingFooter } from "./branding";
import { appendComplianceFooter } from "./compliance";

const unsubscribeUrl = "https://api.example.com/v1/unsubscribe?token=abc.def";
const both = (html: string) =>
  appendBrandingFooter(appendComplianceFooter({ html, text: "Hi" }, { postalAddress: "1 Main St\nLondon", unsubscribeUrl }), { url: "https://rootmail.io" });

test("footers go inside the email, address first, in the email's own font", () => {
  const { html, text } = both(`<html><body style="margin:0"><td style="font-family:Georgia,'Times New Roman',serif">Hi</td></body></html>`);
  assert.match(html, /Hi<\/td><div[^>]*font-family:Georgia,'Times New Roman',serif[^>]*>1 Main St<br\/>London<br\/><a[^>]*>Unsubscribe<\/a><\/div><div[^>]*>Sent with <a[^>]*>rootmail<\/a><\/div><\/body><\/html>$/);
  assert.doesNotMatch(html, /border-top/);
  assert.equal(text, `Hi\n\n--\n1 Main St\nLondon\nUnsubscribe: ${unsubscribeUrl}\n\nSent with rootmail: https://rootmail.io`);
});

test("a fragment, or a font we can't repeat, still gets a readable footer", () => {
  assert.match(both("<p>Hi</p>").html, /^<p>Hi<\/p>\n<div[^>]*font-family:-apple-system/);
  assert.match(both('<body style="font-family:&quot;Inter&quot;,sans-serif">Hi</body>').html, /<div[^>]*font-family:-apple-system/);
});

test("a template with its own unsubscribe link isn't given another", () => {
  const { html, text } = appendComplianceFooter(
    { html: `<p>Hi <a href="https://api.example.com/v1/unsubscribe?token&#x3D;abc.def">Stop</a></p>`, text: "Hi" },
    { postalAddress: "1 Main St", unsubscribeUrl },
  );
  assert.equal(html.match(/abc\.def/g)!.length, 1);
  assert.match(html, />1 Main St<\/div>$/);
  assert.match(text, /Unsubscribe: /);
});
