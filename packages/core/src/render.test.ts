import assert from "node:assert/strict";
import { test } from "node:test";
import { assertRenderable, htmlToText, missingPlaceholders, render } from "./render";

const url = "https://api.example.com/v1/unsubscribe?token=abc=&confirm=1";

test("links and names come out whole in the subject and the text part", () => {
  const out = render({
    subject: "{{name}}'s order",
    html: '<p>{{name}}</p><a href="{{unsubscribe_url}}">Unsubscribe</a>',
    text: "{{name}}\n{{unsubscribe_url}}",
    variables: { name: "Tom & Jo", unsubscribe_url: url },
  });
  assert.equal(out.subject, "Tom & Jo's order");
  assert.equal(out.text, `Tom & Jo\n${url}`);
  assert.match(out.html, /<p>Tom &amp; Jo<\/p>/);
  // A text part we make from the HTML keeps the address too.
  assert.equal(render({ subject: "s", html: out.html }).text, `Tom & Jo\nUnsubscribe (${url})`);
});

test("text made from HTML reads like text", () => {
  assert.equal(htmlToText("<p>it&#x27;s &#8212; 5 &lt; 6 &amp;lt;</p>"), "it's \u2014 5 < 6 &lt;");
  assert.equal(htmlToText('<a href="https://x.example">https://x.example</a> <a href="#">top</a>'), "https://x.example top");
});

test("a template that could never be sent is refused, and says where", () => {
  const bad = (html: string, why: RegExp) => assert.throws(() => assertRenderable({ subject: "ok", html }), (e: any) => e.statusCode === 422 && why.test(e.message));
  bad("<p>\n{{#if name}}Hi</p>", /HTML isn't finished/);
  bad("<p>\n\n{{name</p>", /HTML isn't finished, on line 3/);
  bad("{{#if a}}x{{/unless}}", /isn't finished/);
  bad("{{formatDate created}}", /\{\{formatDate …\}\}/);
  bad("{{> header}}", /\{\{> header\}\}/);
  assertRenderable({ subject: "{{a.b}}", html: "{{#if a}}{{a}}{{else}}x{{/if}}{{#each items}}{{this.name}}{{/each}}{{{raw}}}", text: null });
});

test("finds the gaps, and a fallback fills them", () => {
  const gaps = (html: string, v: Record<string, unknown> = {}) => missingPlaceholders({ subject: "Hi {{first_name}}", html }, { first_name: "Ada", ...v });
  assert.deepEqual(gaps("{{city}} {{plan.name}} {{city}}"), ["city", "plan.name"]);
  assert.deepEqual(gaps("{{city}}", { city: "" }), []);
  assert.deepEqual(gaps("{{#if city}}{{city}}{{else}}your town{{/if}}"), []);
  assert.deepEqual(gaps("{{#unless city}}{{town}}{{/unless}}"), ["town"]);
  assert.deepEqual(gaps("{{#each items}}{{name}}{{/each}}", { items: [{ name: "x" }] }), []);
});
