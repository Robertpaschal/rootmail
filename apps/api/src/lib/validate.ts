import { z } from "zod";
import { Errors } from "@rootmail/core";

// A missing field reads "Required" rather than a sentence about types.
z.config({ customError: (issue) => (issue.code === "invalid_type" && issue.input === undefined ? "Required" : undefined) });

/** A UTC time, with or without seconds: 2027-01-01T09:00Z or 2027-01-01T09:00:00Z. */
export const utcTime = () =>
  z.string().refine((v) => z.iso.datetime().safeParse(v).success || z.iso.datetime({ precision: -1 }).safeParse(v).success, "Invalid datetime");

/**
 * Parse `data` against a Zod schema, throwing a 422 AppError on failure.
 * Returns the schema's *output* type (so `.default()` / `.coerce` are respected).
 */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw Errors.validation("Request validation failed", result.error.flatten());
  }
  return result.data;
}
