import { ImageResponse } from "next/og";
import { SHARE_SIZE, pageCard, shareFonts, dnsFigure } from "@rootmail/design/share";

// The share card for this page, drawn by the one card system in
// packages/design/src/share/cards.tsx (real fonts, the page's own picture).
export const size = SHARE_SIZE;
export const contentType = "image/png";
export const alt = 'Check a domain with rootmail';

export default function Image() {
  return new ImageResponse(pageCard({ kicker: "Check a domain", lead: "What does the internet", accent: "say about your email?", tone: "brass", domain: "rootmail.io/check", figure: dnsFigure() }), { ...SHARE_SIZE, fonts: shareFonts() });
}
