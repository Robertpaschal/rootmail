import { ImageResponse } from "next/og";
import { SHARE_SIZE, datedFigure, pageCard, shareFonts } from "@rootmail/design/share";
import { changelog } from "@/lib/changelog";

const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// The share card for this page, drawn by the one card system in
// packages/design/src/share/cards.tsx (real fonts, the page's own picture).
export const size = SHARE_SIZE;
export const contentType = "image/png";
export const alt = 'The rootmail changelog';

export default function Image() {
  return new ImageResponse(pageCard({ kicker: "Changelog", lead: "Everything shipped,", accent: "dated.", tone: "lavender", domain: "rootmail.io/changelog", figure: datedFigure(changelog.slice(0, 3).map((e) => ({ date: day(e.date), text: e.title }))) }), { ...SHARE_SIZE, fonts: shareFonts() });
}
