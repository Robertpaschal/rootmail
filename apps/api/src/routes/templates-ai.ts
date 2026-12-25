import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { generateTemplateDraft } from "../lib/ai";
import { loadOrg } from "../lib/features";
import { askOneQuestion } from "../lib/questions";
import { requirePermission } from "../lib/permissions";
import { parse } from "../lib/validate";

const draftBody = z.object({ prompt: z.string().min(1).max(2000) });

export async function templateAiRoutes(app: FastifyInstance): Promise<void> {
  // Draft a template from a prompt. Metered against the plan's monthly AI
  // credits; a tighter per-route rate limit also caps burst abuse (inference
  // is expensive). Returns editor doc blocks (safe by construction).
  app.post(
    "/v1/templates/ai-draft",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (req) => {
      await requirePermission(req, "content.manage");
      const { prompt } = parse(draftBody, req.body);
      const org = await loadOrg(req);

      // A draft is one question to the assistant, counted like any other.
      const { used, allowance, draft } = await askOneQuestion(org, async () => {
        const draft = await generateTemplateDraft(prompt);
        return { result: draft, answered: draft.source !== "mock" };
      }).then((r) => ({ ...r, draft: r.result }));

      return {
        object: "ai_draft",
        subject: draft.subject,
        blocks: draft.blocks,
        source: draft.source,
        credits: { used, allowance },
      };
    },
  );
}
