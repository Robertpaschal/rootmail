import type { Metadata } from "next";
import Link from "next/link";
import { Line } from "@rootmail/design";
import { AuthShell } from "@/components/app/auth-shell";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "Not found", robots: { index: false } };

export default function NotFound() {
  return (
    <AuthShell title={<>Nothing lives <em>at this address.</em></>} description="The link may be old, or the page moved.">
      <div className="space-y-6">
        <Line
          scale="page"
          fluid
          stations={[
            { label: "You asked", state: "witnessed" },
            { label: "We looked", state: "witnessed" },
            { label: "Page", state: "stopped", reason: "404 · nothing here" },
          ]}
        />
        <Link href="/" className={buttonVariants({ className: "w-full" })}>
          Go to Overview
        </Link>
      </div>
    </AuthShell>
  );
}
