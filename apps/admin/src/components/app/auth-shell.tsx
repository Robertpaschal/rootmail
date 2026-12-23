import type { ReactNode } from "react";
import { Lock } from "lucide-react";
import { Logo } from "./logo";

/**
 * Every signed-out staff page: a warm night ground with light, the form on a
 * raised brass-rimmed card, and the wordmark the sites end on. It says
 * "internal" twice, in the tag and above the title, so nobody signs in here
 * thinking it is the customer dashboard.
 */
export function AuthShell({
  title,
  description,
  children,
  footer,
}: {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <main className="auth-ground flex min-h-screen flex-col overflow-hidden">
      <header className="flex h-16 items-center px-5 sm:px-8">
        <Logo />
      </header>
      <div className="flex flex-1 items-center justify-center px-4 py-8 sm:px-6">
        <div className="w-full max-w-[25rem] motion-safe:animate-fade-rise">
          <div className="auth-card p-6 sm:p-8">
            <p className="mb-4 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <span aria-hidden className="grid size-7 place-items-center rounded-xl bg-brass text-brass-ink shadow-e1">
                <Lock className="size-3.5" />
              </span>
              Staff console
            </p>
            <h1 className="text-[1.75rem] font-semibold leading-tight tracking-tight">{title}</h1>
            {description ? <p className="mt-2 text-[0.95rem] leading-relaxed text-muted-foreground">{description}</p> : null}
            <div className="mt-6">{children}</div>
          </div>
          {footer ? <div className="mt-5 text-center text-sm">{footer}</div> : null}
        </div>
      </div>
      <p aria-hidden="true" className="auth-wordmark">rootmail</p>
    </main>
  );
}
