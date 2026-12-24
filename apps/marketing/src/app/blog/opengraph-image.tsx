import { ImageResponse } from "next/og";
import { SHARE_SIZE, pageCard, shareFonts } from "@rootmail/design/share";

// The share card for this page, drawn by the one card system in
// packages/design/src/share/cards.tsx (real fonts, the page's own picture).
export const size = SHARE_SIZE;
export const contentType = "image/png";
export const alt = 'The rootmail blog';

export default function Image() {
  return new ImageResponse(pageCard({ kicker: "Blog", lead: "From the rootmail team.", tone: "blush", domain: "rootmail.io/blog" }), { ...SHARE_SIZE, fonts: shareFonts() });
}
