import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { guessColumns, hasLeft, parseCsv, readTable, reasonFromFileName, toContacts, toSuppressions } from "./csv";

const people = (text: string) => {
  const t = readTable(text);
  return toContacts(t, guessColumns(t));
};
const reasons = (text: string) => toSuppressions(readTable(text)).entries.map((e) => [e.email, e.reason]);

describe("reading a file", () => {
  it("keeps commas, quotes and line breaks that are inside quotes", () => {
    assert.deepEqual(parseCsv('a,b\r\n"Okafor, Mira","said ""hi""\nand left"\n'), [
      ["a", "b"],
      ["Okafor, Mira", 'said "hi"\nand left'],
    ]);
  });
  it("reads semicolons, tabs and a byte order mark", () => {
    assert.deepEqual(parseCsv("\uFEFFemail;name\na@x.co;Ada, L"), [["email", "name"], ["a@x.co", "Ada, L"]]);
    assert.deepEqual(parseCsv("email\tname\na@x.co\tAda"), [["email", "name"], ["a@x.co", "Ada"]]);
  });
  it("takes a bare list of addresses", () => {
    assert.deepEqual(people("a@x.co\nb@x.co").entries, [{ email: "a@x.co" }, { email: "b@x.co" }]);
  });
});

describe("people from other providers", () => {
  it("Mailchimp: tags, its own fields, and the ones who left", () => {
    const { entries } = people(
      'Email Address,First Name,Last Name,Company,OPTIN_TIME,UNSUB_TIME,TAGS\n' +
        'mira@x.co,Mira,Okafor,"Shop, Inc",2024-01-01 10:00:00,,"""vip"",""beta"""\n' +
        "tobi@x.co,Tobi,Ade,,2024-01-01 10:00:00,2024-05-01 10:00:00,\n",
    );
    assert.deepEqual(entries[0], {
      email: "mira@x.co", first_name: "Mira", last_name: "Okafor", tags: ["vip", "beta"], metadata: { company: "Shop, Inc" },
    });
    assert.equal(entries[1].status, "unsubscribed");
  });
  it("Mailgun: subscribed False is not a yes, and vars become fields", () => {
    const { entries } = people('address,name,subscribed,vars\na@x.co,Ada,True,"{""plan"":""pro""}"\nb@x.co,Ben,False,{}\n');
    assert.deepEqual(entries[0].metadata, { plan: "pro" });
    assert.deepEqual(entries.map((e) => hasLeft(e.status)), [false, true]);
  });
  it("Resend: unsubscribed true means they left", () => {
    const { entries } = people("id,email,first_name,unsubscribed\n1,a@x.co,Ada,false\n2,b@x.co,Ben,true\n");
    assert.deepEqual(entries.map((e) => hasLeft(e.status)), [false, true]);
    assert.equal(entries[0].metadata, undefined);
  });
  it("picks the column that holds addresses, not the one that is only named like it", () => {
    const { entries, without } = people("Street address,Contact email\n1 Main St,a@x.co\n2 Main St,\n");
    assert.equal(entries[0].email, "a@x.co");
    assert.deepEqual(entries[0].metadata, { street_address: "1 Main St" });
    assert.equal(without, 1);
  });
});

describe("do-not-send lists", () => {
  it("Amazon SES", () => {
    assert.deepEqual(
      reasons('{"SuppressedDestinationSummaries":[{"EmailAddress":"a@x.co","Reason":"BOUNCE"},{"EmailAddress":"b@x.co","Reason":"COMPLAINT"}]}'),
      [["a@x.co", "bounce"], ["b@x.co", "complaint"]],
    );
  });
  it("Postmark", () => {
    assert.deepEqual(
      reasons("EmailAddress,SuppressionReason,Origin\na@x.co,HardBounce,Recipient\nb@x.co,SpamComplaint,Recipient\nc@x.co,ManualSuppression,Customer"),
      [["a@x.co", "bounce"], ["b@x.co", "complaint"], ["c@x.co", "manual"]],
    );
  });
  it("SendGrid: the mail server's words are a bounce", () => {
    assert.deepEqual(reasons('status,reason,email,created\n5.1.1,"550 5.1.1 User unknown, try later",a@x.co,1700000000'), [["a@x.co", "bounce"]]);
  });
  it("Mailgun bounces", () => {
    assert.deepEqual(reasons("address,code,error,created_at\na@x.co,550,No such user,Fri"), [["a@x.co", "bounce"]]);
  });
  it("Resend", () => {
    assert.deepEqual(reasons("to,last_event\na@x.co,bounced\nb@x.co,complained"), [["a@x.co", "bounce"], ["b@x.co", "complaint"]]);
  });
  it("says so when a file gives no reason, and reads it from the file's name", () => {
    assert.deepEqual(reasons("email,created\na@x.co,1700000000"), [["a@x.co", null]]);
    assert.equal(reasonFromFileName("suppression_unsubscribes.csv"), "unsubscribe");
    assert.equal(reasonFromFileName("spam_reports.csv"), "complaint");
    assert.equal(reasonFromFileName("export.csv"), null);
  });
});
