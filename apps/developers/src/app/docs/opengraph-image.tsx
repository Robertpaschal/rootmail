import { ImageResponse } from "next/og";
import { SHARE_SIZE, docCard, shareFonts } from "@rootmail/design/share";

// The share card for this page, drawn by the one card system in
// packages/design/src/share/cards.tsx (real fonts, the page's own picture).
export const size = SHARE_SIZE;
export const contentType = "image/png";
export const alt = 'The rootmail API reference';

export default function Image() {
  return new ImageResponse(docCard({ title: "Follow one email through the API.", summary: "Send, track, market and prove, in the order an email lives.", tone: "brass" }), { ...SHARE_SIZE, fonts: shareFonts() });
}
