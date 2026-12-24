import { ImageResponse } from "next/og";
import { SHARE_SIZE, pageCard, shareFonts, chipsFigure } from "@rootmail/design/share";

// The share card for this page, drawn by the one card system in
// packages/design/src/share/cards.tsx (real fonts, the page's own picture).
export const size = SHARE_SIZE;
export const contentType = "image/png";
export const alt = 'Talk to rootmail';

export default function Image() {
  return new ImageResponse(pageCard({ kicker: "Contact", lead: "Let\u2019s talk.", tone: "sky", domain: "rootmail.io/contact", figure: chipsFigure(["General", "Sales", "Enterprise", "Support"]) }), { ...SHARE_SIZE, fonts: shareFonts() });
}
