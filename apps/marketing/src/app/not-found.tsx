import type { Metadata } from "next";
import Link from "next/link";
import { Navbar } from "@/components/site/navbar";
import { Footer } from "@/components/site/footer";
import { LostPage } from "@/components/site/lost-page";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Not found", robots: { index: false } };

export default function NotFound() {
  return (
    <>
      <Navbar />
      <main id="main-content" tabIndex={-1} className="px-3 pb-4 sm:px-5">
        <LostPage
          code="404"
          title={<>Nothing lives <em className="block">at this address.</em></>}
          body="The link may be old, or a letter got lost on the way. Everything else is where you left it."
          stations={[
            { label: "You asked", state: "witnessed" },
            { label: "We looked", state: "witnessed" },
            { label: "Page", state: "stopped", reason: "404 · nothing at this address" },
          ]}
        >
          <Link href="/" className={cn(buttonVariants({ size: "lg" }))}>
            Go home
          </Link>
          <Link href="/pricing" className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
            See pricing
          </Link>
          <Link href="/contact" className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
            Tell us
          </Link>
        </LostPage>
      </main>
      <Footer />
    </>
  );
}
