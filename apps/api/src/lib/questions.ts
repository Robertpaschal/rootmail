import { entitlementsFor, type Organization, releaseQuestion, reserveQuestion, usageForOrg } from "@rootmail/db";
import { questionsUsedUp } from "./limits";

/** `allowance` is -1 when there is no limit, because `null` reads as "unknown" over the wire. */
export interface QuestionMeter {
  used: number;
  allowance: number;
}

/**
 * Ask the assistant one thing and count one question, however many steps the
 * model takes to answer it. The steps are our cost; the question is what the
 * person asked for. It is counted first, so questions sent together can't pass
 * the limit, and given back when nothing was answered.
 */
export async function askOneQuestion<T>(
  org: Organization,
  run: () => Promise<{ result: T; answered: boolean }>,
): Promise<QuestionMeter & { result: T }> {
  const e = await entitlementsFor(org);
  if (!(await reserveQuestion(org.id, e.assistantQuestions))) {
    throw questionsUsedUp(e, (await usageForOrg(org.id)).questions);
  }
  let answered = false;
  try {
    const out = await run();
    answered = out.answered;
    if (!answered) await releaseQuestion(org.id);
    return { result: out.result, ...(await questionMeter(org)) };
  } catch (err) {
    if (!answered) await releaseQuestion(org.id).catch(() => {});
    throw err;
  }
}

export async function questionMeter(org: Organization): Promise<QuestionMeter> {
  const [e, usage] = await Promise.all([entitlementsFor(org), usageForOrg(org.id)]);
  return { used: usage.questions, allowance: e.assistantQuestions ?? -1 };
}
