import { redirect } from "next/navigation";
import { AlertTriangle } from "lucide-react";
import { adminApi, ConnectionError } from "@/lib/admin-api";
import { Logo } from "@/components/app/logo";
import { MobileNav, Nav } from "@/components/app/nav";
import { Topbar } from "@/components/app/topbar";
import type { StaffUser } from "@/lib/types";

/**
 * Every page behind this layout is per-request by definition: it is gated on a
 * staff session and renders one org's live data.
 *
 * Declaring that explicitly rather than letting Next infer it. The inference is
 * environment-sensitive — `/content/changelog/new` is a synchronous component
 * with no fetch, so on a machine where the layout's `adminApi.me()` short-
 * circuits it became statically prerenderable, and prerendering a page whose
 * only child is a client component tripped a React Server Components manifest
 * bug: "Could not find the module …#ChangelogEditor in the React Client
 * Manifest". It built clean locally and failed in the Docker image build, which
 * is the worst place to discover it — CI blocks the deploy, and the cached
 * `.next` on a dev machine hides it.
 *
 * A staff console has no statically prerenderable pages. Saying so removes the
 * whole class of failure rather than the one route that hit it.
 */
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  let staff: StaffUser;
  try {
    staff = (await adminApi.me()).staff;
  } catch (err) {
    // API unreachable → show a clear message instead of redirecting (a redirect
    // here would loop, since the login page can't reach the API either).
    if (err instanceof ConnectionError) {
      return (
        <main className="auth-ground flex min-h-screen items-center justify-center p-6">
          <div className="panel flex max-w-md flex-col items-center gap-3 p-8 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-stopped-tint text-stopped">
              <AlertTriangle className="size-5" aria-hidden />
            </span>
            <h1 className="text-xl font-semibold">The console can&apos;t reach the API</h1>
            <p className="text-sm text-muted-foreground">{err.message}</p>
          </div>
        </main>
      );
    }
    // Expired/invalid session → back to login (middleware won't bounce us back).
    redirect("/login");
  }

  return (
    <div className="min-h-screen">
      <a href="#main-content" className="skip-link">Skip to content</a>
      {/* Fixed, full-height sidebar — stays put while the page scrolls; the nav
          scrolls internally if it ever overflows. */}
      <aside className="console-nav fixed inset-y-0 left-0 z-40 hidden w-64 flex-col text-foreground md:flex">
        <div className="flex h-16 items-center px-5">
          <Logo />
        </div>
        <div className="flex-1 overflow-y-auto px-3 pb-6 pt-2">
          <Nav />
        </div>
        <p className="px-5 pb-5 text-xs leading-relaxed text-muted-foreground/80">
          Staff only. Every customer on these pages is real.
        </p>
      </aside>
      <div className="flex min-h-screen min-w-0 flex-col md:pl-64">
        <Topbar staff={staff} />
        <MobileNav />
        <main id="main-content" tabIndex={-1} className="admin-content min-w-0 flex-1 px-3 pb-16 pt-3 sm:px-6 sm:pt-4 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
