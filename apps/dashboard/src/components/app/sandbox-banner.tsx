import Link from "next/link";
import { FlaskConical } from "lucide-react";
import { SandboxToggle } from "./sandbox-toggle";

/**
 * The unmissable "you are in the Sandbox" strip. Everything on screen in this
 * mode is test data: sends are simulated (rendered and recorded, but handed to
 * no provider, so they cost nothing and reach nobody), and nothing from your
 * live workspace shows here.
 *
 * The way out lives IN THE BANNER, not buried in a picker — you came here on
 * purpose from Developers → Testing, and leaving should be just as direct.
 *
 * The one exception to "nothing leaves" — and the reason the sandbox is worth
 * anything — is mail to a reserved test recipient, which really does go out.
 */
export function SandboxBanner({
  workspaceName,
  liveId = null,
  liveName = null,
}: {
  workspaceName?: string | null;
  /** The live workspace to return to. */
  liveId?: string | null;
  liveName?: string | null;
}) {
  return (
    <div className="bg-secondary">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm md:px-8">
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-brass-tint px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-brass-text">
          <FlaskConical className="size-3.5 shrink-0" />
          {workspaceName || "Sandbox"}
        </span>
        <span className="min-w-0 text-muted-foreground">Emails you send here reach no one.</span>
        <Link href="/testing" className="inline-flex min-h-8 items-center font-medium text-foreground underline underline-offset-4 hover:no-underline">
          Test real delivery
        </Link>
        <SandboxToggle sandboxId={null} liveId={liveId} liveName={liveName} inSandbox variant="banner" />
      </div>
    </div>
  );
}
