import assert from "node:assert/strict";
import { test } from "node:test";
import { AppError } from "@rootmail/core";
import { z } from "zod";
import { updateBody } from "../routes/sequences";
import { parse, utcTime } from "./validate";

test("a partial sequence update fills in nothing, so a rename keeps the steps", () => {
  assert.deepEqual(parse(updateBody, { name: "Welcome" }), { name: "Welcome" });
});

test("a time may leave out its seconds, but not its zone", () => {
  for (const ok of ["2027-01-01T09:00Z", "2027-01-01T09:00:00Z", "2027-01-01T09:00:00.123Z"]) assert.equal(parse(utcTime(), ok), ok);
  for (const bad of ["2027-01-01", "2027-01-01T09:00", "2027-13-01T09:00Z", "soon"]) assert.throws(() => parse(utcTime(), bad), AppError);
});

test("a missing field reads Required", () => {
  assert.throws(
    () => parse(z.object({ to: z.string() }), {}),
    (e: AppError) => JSON.stringify(e.details) === '{"formErrors":[],"fieldErrors":{"to":["Required"]}}',
  );
});
