import { ImageResponse } from "next/og";

/**
 * Share cards for the developer site, drawn in the same warm ground as
 * rootmail.io's card so a link from either site reads as one product. The
 * card carries a code line, because what a developer wants to know from a
 * feed is what calling it looks like.
 */
export const OG_SIZE = { width: 1200, height: 630 };

const PAPER = "#191410";
const INK = "#F3ECE2";
const MUTED = "#A79A8C";
const BRASS = "#E1A847";
const CODE = "#0F0C0A";

const GLOW: Record<string, string> = {
  brass: "rgba(225,168,71,0.30)",
  lavender: "rgba(150,130,235,0.28)",
  blush: "rgba(235,140,110,0.26)",
  sky: "rgba(110,190,225,0.26)",
  sage: "rgba(120,190,150,0.26)",
  linen: "rgba(225,168,71,0.18)",
};

export function ogCard({
  kicker,
  title,
  line,
  code,
  method = "POST",
  ground = "brass",
}: {
  method?: string;
  kicker: string;
  title: string;
  line?: string;
  code?: string;
  ground?: string;
}) {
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
          backgroundImage: `radial-gradient(60% 80% at 100% 0%, ${GLOW[ground] ?? GLOW.brass}, transparent 70%)`,
          color: INK,
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: 34, height: 34, borderRadius: 9, background: BRASS, display: "flex" }} />
          <div style={{ fontSize: 26, letterSpacing: -0.4, display: "flex" }}>rootmail</div>
          <div style={{ fontSize: 22, color: MUTED, display: "flex" }}>developers</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div style={{ fontSize: 22, color: MUTED, display: "flex" }}>{kicker}</div>
          <div style={{ fontSize: 70, lineHeight: 1.04, letterSpacing: -2, maxWidth: 1000, fontFamily: "serif", display: "flex" }}>
            {title}
          </div>
          {line ? <div style={{ fontSize: 26, color: MUTED, maxWidth: 940, lineHeight: 1.35, display: "flex" }}>{line}</div> : null}
        </div>
        {code ? (
          <div
            style={{
              display: "flex",
              alignSelf: "flex-start",
              padding: "16px 22px",
              borderRadius: 18,
              background: CODE,
              border: "1px solid rgba(255,255,255,0.08)",
              fontFamily: "monospace",
              fontSize: 24,
              color: INK,
            }}
          >
            <span style={{ color: BRASS, marginRight: 14 }}>{method}</span>
            {code}
          </div>
        ) : (
          <div style={{ display: "flex" }} />
        )}
      </div>
    ),
    OG_SIZE,
  );
}
