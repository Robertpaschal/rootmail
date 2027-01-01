import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { verifyAnnouncementUnsubToken } from "@rootmail/core";
import { db, setPlatformOptOut, users } from "@rootmail/db";
import { escapeHtml, unsubPage } from "../lib/unsub-page";

export async function announcementRoutes(app: FastifyInstance): Promise<void> {
  // PUBLIC one-click opt-out from staff announcements. GET shows a confirmation
  // page; the &confirm=1 step performs the opt-out, so email-client link
  // prefetchers can't auto-unsubscribe. The token is HMAC-signed (can't forge).
  app.get("/v1/announcements/unsubscribe", async (req, reply) => {
    const { token, confirm } = req.query as { token?: string; confirm?: string };
    const email = token ? verifyAnnouncementUnsubToken(token) : null;
    if (!email) {
      return reply
        .type("text/html")
        .code(400)
        .send(unsubPage("This link doesn't", "<p>It may have been cut short. Open the email again and press the whole link.</p>", "work"));
    }

    if (confirm === "1") {
      await db
        .update(users)
        .set({ announcementOptOutAt: new Date(), updatedAt: new Date() })
        .where(eq(users.email, email));
      // …and write it through to the suppression list, so the product's own
      // gate enforces it rather than this one column being the only thing that
      // remembers. Without this we had two unsubscribes that disagreed.
      await setPlatformOptOut(email, true);
      return reply
        .type("text/html")
        .send(
          unsubPage(
            "You're",
            "<p>No more product announcements. Emails about your account and its security still reach you.</p>",
            "unsubscribed",
          ),
        );
    }

    const href = `/v1/announcements/unsubscribe?token=${encodeURIComponent(token!)}&confirm=1`;
    return reply.type("text/html").send(
      unsubPage(
        "Stop these",
        `<p>Stop sending product announcements to <strong>${escapeHtml(email)}</strong>?</p>` +
          `<p><a class="btn" href="${href}">Unsubscribe</a></p>`,
        "emails?",
      ),
    );
  });
}
