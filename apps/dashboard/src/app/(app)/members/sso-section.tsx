import { FeatureLocked, type FeatureLockedInfo, asFeatureLocked } from "@/components/app/feature-locked";
import { ConnectionError as ConnectionErrorCard } from "@/components/app/connection-error";
import { Reveal } from "@/components/app/motion";
import { ApiError, ConnectionError, api } from "@/lib/rootmail";
import type { SsoConnection } from "@/lib/types";
import { SsoManager } from "../settings/sso/sso-manager";

/**
 * The Single sign-on tab of the Team hub — SSO is how the TEAM signs in, so it
 * belongs with the team, not buried in Settings. The API's refusal carries the
 * extra's name, price and link, so this can't disagree with the price list.
 */
export async function SsoSection() {
  let connection: SsoConnection | null = null;
  let locked: FeatureLockedInfo | null = null;
  let failed: string | null = null;
  let errStatus: number | undefined;
  try {
    connection = (await api.getSsoConnection()).connection;
  } catch (err) {
    if (err instanceof ApiError && err.code === "feature_locked") locked = asFeatureLocked(err.details);
    else if (err instanceof ConnectionError || err instanceof ApiError) {
      failed = err.message;
      errStatus = err instanceof ApiError ? err.status : undefined;
    } else {
      failed = "An unexpected error occurred.";
    }
  }

  if (failed) return <ConnectionErrorCard message={failed} status={errStatus} />;
  if (locked) {
    return (
      <Reveal>
        <FeatureLocked info={locked} />
      </Reveal>
    );
  }

  return <SsoManager connection={connection} />;
}
