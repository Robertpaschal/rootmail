import { ImageResponse } from "next/og";
import { SHARE_SIZE, devHomeCard, shareFonts } from "@rootmail/design/share";

// The share card for this page, drawn by the one card system in
// packages/design/src/share/cards.tsx (real fonts, the page's own picture).
export const size = SHARE_SIZE;
export const contentType = "image/png";
export const alt = 'rootmail for developers: one request in, every step back';

export default function Image() {
  return new ImageResponse(devHomeCard(), { ...SHARE_SIZE, fonts: shareFonts() });
}
