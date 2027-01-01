import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SIGNED_IN_HOME } from "@/lib/home";
import { Aurora } from "@rootmail/design";
import { Logo } from "@/components/app/logo";
import { api } from "@/lib/rootmail";
import { getSessionToken } from "@/lib/session";
import { firstSendNote, type FirstSendNote } from "@/lib/first-send-note";
import { ourSetup } from "@/lib/our-setup";
import { OnboardingWizard } from "./onboarding-wizard";

export const metadata: Metadata = { title: "Welcome to rootmail" };
export const dynamic = "force-dynamic";

// The post-signup wizard: gather the little we structurally need (identity +
// compliance address + what they do + how they send today), explaining why at
// each step — then size the account (send volume + contacts + team) and hand off
// to the per-wing pricing with those answers pre-filled.
export default async function OnboardingPage() {
  const token = await getSessionToken();
  if (!token) redirect("/login");

  let orgName = "";
  let userName = "";
  let alreadyDone = false;
  let failed = false;
  let sendNote: FirstSendNote | null = null;
  let byoAvailable = false;
  let ours = ourSetup(null);
  try {
    const [me, org, access, sendingProvider] = await Promise.all([
      api.me(),
      api.getOrganization(),
      // Only feeds the step-4 note; an unavailable check must not wedge onboarding.
      api.sendingAccess().catch(() => null),
      // Step 3's choice of setup; the API sets `byo` only when the flag is on.
      api.getSendingProvider().catch(() => null),
    ]);
    byoAvailable = sendingProvider?.byo === true;
    alreadyDone = me.onboarding_completed !== false;
    orgName = org.name;
    userName = me.user.name ?? "";
    ours = ourSetup(access);
    sendNote = firstSendNote(access, me.user.email);
  } catch {
    failed = true;
  }
  // Redirects live OUTSIDE the try — redirect() throws, and a catch would eat it.
  // A transient failure falls back to the app rather than wedging a new user here.
  if (failed || alreadyDone) redirect(SIGNED_IN_HOME);

  return (
    <div className="auth-ground relative isolate flex min-h-screen flex-col overflow-hidden">
      <Aurora colors={["41 90% 60%", "16 95% 76%", "150 40% 62%"]} alpha={0.3} size="70%" />
      <header className="flex h-16 items-center px-5 pt-[env(safe-area-inset-top)] sm:px-8">
        <Logo className="text-lg" />
      </header>
      <main className="mx-auto w-full max-w-5xl px-3 pb-10 sm:px-4">
        <div className="rounded-[2rem] bg-card px-4 py-6 shadow-e3 sm:px-8 sm:py-8 md:rounded-[2.5rem] md:px-10 md:py-10">
          <OnboardingWizard orgName={orgName} userName={userName} sendNote={sendNote} byoAvailable={byoAvailable} ours={ours} />
        </div>
      </main>
      <p aria-hidden="true" className="auth-wordmark mt-auto">rootmail</p>
    </div>
  );
}
