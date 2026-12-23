import { OG_SIZE, ogCard } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = "image/png";
export const alt = "The rootmail developer documentation";

export default function Image() {
  return ogCard({
    kicker: "Documentation",
    title: "Everything the dashboard does, in code.",
    line: "Sending, templates, audiences, webhooks and signed proof behind one key.",
  });
}
