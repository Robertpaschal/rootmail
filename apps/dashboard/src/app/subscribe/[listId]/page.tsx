import type { Metadata } from "next";
import { CheckCircle2, MailCheck } from "lucide-react";
import { Aurora } from "@rootmail/design";
import { SignupForm } from "./signup-form";

const API_URL = process.env.ROOTMAIL_API_URL ?? "http://localhost:4000";

interface SubscribeInfo {
  list_id: string;
  audience_name: string;
  org_name: string;
  double_opt_in: boolean;
  redirect_url: string | null;
}

async function loadInfo(listId: string): Promise<SubscribeInfo | null> {
  try {
    const res = await fetch(`${API_URL.replace(/\/$/, "")}/v1/subscribe/info?list=${encodeURIComponent(listId)}`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    return (await res.json()) as SubscribeInfo;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ listId: string }> }): Promise<Metadata> {
  const { listId } = await params;
  const info = await loadInfo(listId);
  return { title: info ? `Subscribe · ${info.org_name}` : "Subscribe" };
}

// The PUBLIC hosted signup page for one audience — the link a customer shares on
// their site, bio, or blog. Branded with THEIR name; rootmail stays a whisper in
// the footer. ?state=… renders the post-submit screens for embed-form redirects.
export default async function HostedSubscribePage({
  params,
  searchParams,
}: {
  params: Promise<{ listId: string }>;
  searchParams: Promise<{ state?: string }>;
}) {
  const { listId } = await params;
  const { state } = await searchParams;
  const info = await loadInfo(listId);

  const Done = ({ icon: Icon, title, body }: { icon: typeof MailCheck; title: string; body: string }) => (
    <div className="text-center">
      <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-brass text-brass-ink shadow-e2">
        <Icon className="size-7" strokeWidth={1.8} />
      </span>
      <h2 className="mt-5 text-[1.5rem] font-semibold tracking-[-0.02em]">{title}</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{body}</p>
    </div>
  );

  return (
    <div className="auth-ground relative isolate flex min-h-screen items-center justify-center px-4 py-10">
      <Aurora colors={["41 90% 60%", "16 95% 76%", "262 70% 70%"]} alpha={0.26} size="70%" />
      <div className="w-full max-w-md">
        {!info ? (
          <div className="rounded-[2rem] bg-card p-8 text-center shadow-e3">
            <h1 className="text-[1.5rem] font-semibold tracking-[-0.02em]">This page isn&apos;t available</h1>
            <p className="mt-2 text-[15px] text-muted-foreground">
              This signup link is no longer active. If someone sent it to you, let them know.
            </p>
          </div>
        ) : (
          <div className="rounded-[2rem] bg-card p-7 text-foreground shadow-e3 sm:p-9">
            <p className="text-[13px] font-semibold text-muted-foreground">{info.org_name}</p>
            <h1 className="mt-1 text-balance text-[2rem] font-semibold leading-[1.08] tracking-[-0.03em]">{info.audience_name}</h1>
            <p className="mb-7 mt-3 text-[15px] text-muted-foreground">
              {info.double_opt_in
                ? "Enter your email and confirm from your inbox. Unsubscribe anytime."
                : "Enter your email to join. Unsubscribe anytime."}
            </p>

            {state === "confirm_sent" ? (
              <Done icon={MailCheck} title="Check your email" body="Click the confirmation link we just sent and you're on the list." />
            ) : state === "subscribed" || state === "waitlisted" ? (
              <Done
                icon={CheckCircle2}
                title={state === "subscribed" ? "You're subscribed" : "You're on the list"}
                body={state === "subscribed" ? `Welcome. You'll hear from ${info.org_name} soon.` : `${info.org_name} will finish adding you shortly.`}
              />
            ) : (
              <SignupForm listId={info.list_id} orgName={info.org_name} redirectUrl={info.redirect_url} />
            )}
          </div>
        )}
        <p className="mt-5 text-center text-xs text-muted-foreground">
          Powered by <span className="font-medium">rootmail</span>
        </p>
      </div>
    </div>
  );
}
