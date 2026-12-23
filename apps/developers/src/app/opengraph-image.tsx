import { OG_SIZE, ogCard } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "rootmail for developers: one call to send, one honest word back";

export default function Image() {
  return ogCard({
    kicker: "Email API, SDK and CLI",
    title: "One call to send. One honest word back.",
    line: "Sending, templates, audiences, webhooks and signed proof behind one key.",
    code: "/v1/messages  →  202 queued",
  });
}
