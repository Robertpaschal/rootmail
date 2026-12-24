import { ImageResponse } from "next/og";
import { SHARE_SIZE, pricingCard, shareFonts } from "@rootmail/design/share";
import { MODEL, fmt } from "@/lib/plan-model";
// The share card for this page, drawn by the one card system in
// packages/design/src/share/cards.tsx (real fonts, the page's own picture).
export const size = SHARE_SIZE;
export const contentType = "image/png";
export const alt = 'rootmail pricing: you pay for emails, people and clients';

export default function Image() {
  return new ImageResponse(pricingCard([
      { name: "Emails", free: `${fmt(MODEL.free.emailsPerMonth)} a month free`, then: `then ${fmt(MODEL.emails.blockSize)} for $${MODEL.emails.steps[0].price}` },
      { name: "People", free: `${fmt(MODEL.free.people)} free`, then: `then from $${MODEL.people.steps[0].per1000} per 1,000` },
      { name: "Clients", free: `${MODEL.free.clients} free, ${MODEL.paid.clientsIncluded} on Paid`, then: `then $1 each, up to $${MODEL.clients.cap}` },
    ]), { ...SHARE_SIZE, fonts: shareFonts() });
}
