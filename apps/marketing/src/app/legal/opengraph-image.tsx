import { ImageResponse } from "next/og";
import { SHARE_SIZE, pageCard, shareFonts, chipsFigure } from "@rootmail/design/share";

// The share card for this page, drawn by the one card system in
// packages/design/src/share/cards.tsx (real fonts, the page's own picture).
export const size = SHARE_SIZE;
export const contentType = "image/png";
export const alt = 'rootmail legal';

export default function Image() {
  return new ImageResponse(pageCard({ kicker: "Legal", lead: "The terms,", accent: "in plain words.", tone: "linen", domain: "rootmail.io/legal", figure: chipsFigure(["Terms", "Privacy", "Security", "Data processing"]) }), { ...SHARE_SIZE, fonts: shareFonts() });
}
