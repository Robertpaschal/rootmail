import { ImageResponse } from "next/og";
import { SHARE_SIZE, pageCard, shareFonts, custodyFigure } from "@rootmail/design/share";

// Drawn by the one card system in packages/design/src/share/cards.tsx.
export const size = SHARE_SIZE;
export const contentType = "image/png";
export const alt = "Rootmail: a signed record of every email";

export default function Image() {
  return new ImageResponse(pageCard({ kicker: "Proof", lead: "“I never got that email.”", accent: "Here's the record.", tone: "night", domain: "rootmail.io/proof", figure: custodyFigure() }), { ...SHARE_SIZE, fonts: shareFonts() });
}
