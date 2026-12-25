import type { Metadata } from "next";
import Link from "next/link";
import { DevFooter, DevNavbar } from "@/components/site/dev-shell";
import { LostPage } from "@/components/site/lost-page";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Not found", robots: { index: false } };

export default function NotFound() {
  return (
    <>
      <DevNavbar />
      <main id="main-content" tabIndex={-1} className="px-3 pb-4 sm:px-5">
        <LostPage
          code="404"
          title={<>No page <em className="block">at this address.</em></>}
          body="The doc may have moved, or the link is old. The docs home lists every page."
          stations={[
            { label: "GET", state: "witnessed" },
            { label: "Routed", state: "witnessed" },
            { label: "Page", state: "stopped", reason: "404 · not found" },
          ]}
        >
          <Link href="/docs" className={cn(buttonVariants({ size: "lg" }))}>
            All docs
          </Link>
          <Link href="/docs/quickstart" className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
            Quickstart
          </Link>
          <Link href="/" className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
            Developer home
          </Link>
        </LostPage>
      </main>
      <DevFooter />
    </>
  );
}
