import { ImageResponse } from "next/og";
import { SHARE_SIZE, pageCard, shareFonts, custodyFigure } from "@rootmail/design/share";

// The share card for this page, drawn by the one card system in
// packages/design/src/share/cards.tsx (real fonts, the page's own picture).
export const size = SHARE_SIZE;
export const contentType = "image/png";
export const alt = 'About rootmail';

export default function Image() {
  return new ImageResponse(pageCard({ kicker: "About", lead: "Email is a chain\nof custody.", accent: "Nobody kept the record.", tone: "night", domain: "rootmail.io/about", figure: custodyFigure() }), { ...SHARE_SIZE, fonts: shareFonts() });
}
