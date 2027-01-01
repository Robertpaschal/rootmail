import type { Metadata } from "next";
import Link from "next/link";
import { Aurora, Line } from "@rootmail/design";
import { Logo } from "@/components/app/logo";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Not found", robots: { index: false } };

// An address with nothing at it, told as a stopped line with the way forward.
export default function NotFound() {
  return (
    <div className="auth-ground relative isolate flex min-h-screen flex-col overflow-hidden">
      <Aurora colors={["41 90% 60%", "262 70% 70%", "16 95% 76%"]} alpha={0.3} size="70%" />
      <header className="flex h-16 items-center px-5 pt-[env(safe-area-inset-top)] sm:px-8">
        <Logo className="text-lg" />
      </header>
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col items-center justify-center px-4 pb-16 text-center">
        <h1 className="text-balance text-[clamp(2.25rem,6vw,3.25rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
          Nothing lives <em className="block font-accent font-normal italic">at this address.</em>
        </h1>
        <p className="mt-4 max-w-sm text-[15.5px] text-muted-foreground">The link may be old, or the page moved. Your workspace is where you left it.</p>
        <div className="mt-8 w-full rounded-[1.75rem] bg-card p-5 shadow-e3">
          <Line
            scale="page"
            fluid
            stations={[
              { label: "You asked", state: "witnessed" },
              { label: "We looked", state: "witnessed" },
              { label: "Page", state: "stopped", reason: "404 · nothing here" },
            ]}
          />
        </div>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/overview" className={buttonVariants({ size: "lg" })}>
            Go to Home
          </Link>
          <a href="https://rootmail.io" className={buttonVariants({ variant: "outline", size: "lg" })}>
            rootmail.io
          </a>
        </div>
      </main>
    </div>
  );
}
