"use client";

import { useEffect, useState, type ComponentType } from "react";

/**
 * The help and chat button, loaded once the page has settled.
 *
 * The launcher carries the whole assistant (drag, support threads, the chat
 * stream), and none of it is needed to read the page. Loading it while the
 * browser is idle keeps it off the first paint on a phone; the button is
 * fixed to the corner, so its arrival moves nothing.
 */
export function AssistantLauncherLazy() {
  const [Launcher, setLauncher] = useState<ComponentType | null>(null);
  useEffect(() => {
    let live = true;
    const go = () =>
      import("./assistant-launcher").then((m) => live && setLauncher(() => m.AssistantLauncher));
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(go, { timeout: 2500 });
    else setTimeout(go, 1200);
    return () => { live = false; };
  }, []);
  return Launcher ? <Launcher /> : null;
}
