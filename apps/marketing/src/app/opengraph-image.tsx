import { ImageResponse } from "next/og";
import { SHARE_SIZE, homeCard, shareFonts } from "@rootmail/design/share";

// The share card for this page, drawn by the one card system in
// packages/design/src/share/cards.tsx (real fonts, the page's own picture).
export const size = SHARE_SIZE;
export const contentType = "image/png";
export const alt = "rootmail: send your business's email and see what happens next";

export default function Image() {
  return new ImageResponse(homeCard(), { ...SHARE_SIZE, fonts: shareFonts() });
}
