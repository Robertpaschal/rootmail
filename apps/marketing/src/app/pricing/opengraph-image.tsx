import { ImageResponse } from "next/og";

/** The card for rootmail.io/pricing: the claim and the two meters at $0. */
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = "rootmail pricing: you pay for volume, never for features";

const PAPER = "#191410";
const INK = "#F3ECE2";
const MUTED = "#A79A8C";
const BRASS = "#E1A847";
const CARD = "#241D17";

export default function Image() {
  const meters = [
    { k: "Transactional", v: "3,000 sends a month" },
    { k: "Marketing", v: "500 contacts" },
  ];
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 76px",
          background: PAPER,
          backgroundImage: "radial-gradient(60% 80% at 100% 0%, rgba(110,190,225,0.24), transparent 70%), radial-gradient(50% 70% at 0% 100%, rgba(225,168,71,0.22), transparent 70%)",
          color: INK,
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: 34, height: 34, borderRadius: 9, background: BRASS, display: "flex" }} />
          <div style={{ fontSize: 26, letterSpacing: -0.4, display: "flex" }}>rootmail</div>
          <div style={{ fontSize: 22, color: MUTED, display: "flex" }}>pricing</div>
        </div>
        <div style={{ fontSize: 74, lineHeight: 1.03, letterSpacing: -2, maxWidth: 900, fontFamily: "serif", display: "flex" }}>
          You pay for volume, never for features.
        </div>
        <div style={{ display: "flex", gap: 18 }}>
          {meters.map((m) => (
            <div key={m.k} style={{ display: "flex", flexDirection: "column", gap: 8, padding: "22px 26px", borderRadius: 24, background: CARD, minWidth: 330 }}>
              <div style={{ fontSize: 20, color: MUTED, display: "flex" }}>{m.k}</div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 14 }}>
                <div style={{ fontSize: 54, fontWeight: 600, display: "flex" }}>$0</div>
                <div style={{ fontSize: 20, color: MUTED, display: "flex" }}>{m.v}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
