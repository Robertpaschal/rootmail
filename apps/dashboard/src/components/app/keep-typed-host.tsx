"use client";

import { useEffect } from "react";
import { keepTypedOnReset } from "@/lib/keep-typed";

/** One listener for every form that keeps its answers when it's refused. */
export function KeepTypedHost() {
  useEffect(() => keepTypedOnReset(document), []);
  return null;
}
