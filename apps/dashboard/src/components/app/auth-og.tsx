import { ImageResponse } from "next/og";

/**
 * The card a sign-in or sign-up link shows when it is pasted into a chat.
 * The same story as the homepage card: the headline with its serif accent,
 * and the line, solid where the provider confirmed and hollow where the step
 * is a guess. Brass appears once, on the mark.
 */
export const ogSize = { width: 1200, height: 630 };

const GROUND = "#17130F";
const INK = "#F3ECE2";
const MUTED = "#A79A8C";
const BRASS = "#E1A847";
const DIM = "#4A3D2F";

const STATIONS = [
  { label: "Sent", solid: true },
  { label: "Delivered", solid: true },
  { label: "Opened", solid: false },
  { label: "Replied", solid: true },
];

export function authOgImage(title: string, accent: string) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          backgroundColor: GROUND,
          backgroundImage:
            "radial-gradient(circle at 15% 0%, rgba(225,168,71,0.30), rgba(225,168,71,0) 55%), radial-gradient(circle at 100% 100%, rgba(116,181,133,0.16), rgba(116,181,133,0) 50%)",
          color: INK,
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: 44, height: 44, borderRadius: 12, background: BRASS, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="30" height="30" viewBox="0 0 24 24">
              <path fill={GROUND} fillRule="evenodd" clipRule="evenodd" d="M6.3 4.5H17.7A2.8 2.8 0 0 1 20.5 7.3V16.7A2.8 2.8 0 0 1 17.7 19.5H6.3A2.8 2.8 0 0 1 3.5 16.7V7.3A2.8 2.8 0 0 1 6.3 4.5ZM4.9 6 12 11.9 19.1 6 19.1 4.5 4.9 4.5Z" />
            </svg>
          </div>
          <div style={{ fontSize: 30, letterSpacing: -0.6, fontWeight: 600 }}>rootmail</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 40 }}>
          <div style={{ display: "flex", flexWrap: "wrap", fontSize: 76, lineHeight: 1.04, letterSpacing: -2.4, fontWeight: 600, maxWidth: 1000 }}>
            <span style={{ marginRight: 20 }}>{title}</span>
            <span style={{ fontFamily: "serif", fontStyle: "italic", fontWeight: 400 }}>{accent}</span>
          </div>
          <div style={{ display: "flex", alignItems: "center" }}>
            {STATIONS.map((s, i) => (
              <div key={s.label} style={{ display: "flex", alignItems: "center" }}>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 12 }}>
                  <div
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 999,
                      display: "flex",
                      background: s.solid ? INK : "transparent",
                      border: `3px ${s.solid ? "solid" : "dashed"} ${s.solid ? INK : MUTED}`,
                    }}
                  />
                  <div style={{ fontSize: 22, color: s.solid ? INK : MUTED }}>{s.label}</div>
                </div>
                {i < STATIONS.length - 1 ? (
                  <div style={{ width: 150, height: 3, marginBottom: 34, background: STATIONS[i + 1].solid && s.solid ? INK : DIM, display: "flex" }} />
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    ogSize,
  );
}
