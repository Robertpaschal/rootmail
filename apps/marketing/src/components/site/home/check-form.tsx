"use client";

import { useRef } from "react";
import { ArrowRight, Globe } from "lucide-react";

/**
 * The address box and its button as one strip, like a search bar, on every
 * screen. The field reads as a field: its own ground, a globe, a blinking
 * caret until you tap in. Pressing Check with nothing typed puts you in the
 * box instead of showing an error.
 */
export function CheckForm() {
  const input = useRef<HTMLInputElement>(null);
  return (
    <form
      action="/check"
      method="get"
      noValidate
      onSubmit={(e) => {
        if (!input.current?.value.trim()) {
          e.preventDefault();
          input.current?.focus();
        }
      }}
      className="group/strip mt-8 flex h-16 w-full max-w-lg items-center gap-2 rounded-full bg-card pl-5 pr-2 shadow-e3 ring-1 ring-ink/10 transition-shadow duration-interaction focus-within:ring-2 focus-within:ring-ink/40"
    >
      <Globe className="size-5 shrink-0 text-ink-muted" aria-hidden="true" />
      <label htmlFor="cta-domain" className="sr-only">
        Your web address
      </label>
      <div className="relative min-w-0 flex-1">
        <input
          ref={input}
          id="cta-domain"
          name="domain"
          type="text"
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="off"
          placeholder="yourbusiness.com"
          className="peer h-12 w-full bg-transparent font-mono text-[16px] outline-none placeholder:text-ink-muted/70"
        />
        {/* A caret that blinks at the start of the empty box, so it reads as
            somewhere to type. Hidden once focused or filled. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-1/2 h-5 w-[2px] -translate-y-1/2 bg-foreground motion-safe:animate-blink peer-focus:hidden peer-[:not(:placeholder-shown)]:hidden"
        />
      </div>
      <button
        type="submit"
        className="press inline-flex h-12 shrink-0 items-center gap-2 rounded-full bg-foreground px-5 text-sm font-semibold text-background"
      >
        Check <ArrowRight className="size-4" aria-hidden="true" />
      </button>
    </form>
  );
}
