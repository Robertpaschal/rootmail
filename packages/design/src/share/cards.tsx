/* eslint-disable @next/next/no-img-element */
import type { ReactNode } from "react";
import { geist400, geist600, mono500, serifItalic } from "./font-data";

/**
 * SHARE CARDS: what a Rootmail link looks like when it's pasted into a chat
 * or a post. One system for every site, in the real type (Geist and the
 * Instrument Serif accent) and the real palette, but no two pages share a
 * picture: each card shows the thing its page is about, the way the page
 * does. A card is read at phone size, a few centimetres wide, so each has one
 * headline in two lines and one picture, and nothing small enough to need
 * reading. Rendered by next/og in each app; this file has no Next import.
 */
export const SHARE_SIZE = { width: 1200, height: 630 };

const b64 = (s: string) => {
  const bin = typeof atob === "function" ? atob(s) : Buffer.from(s, "base64").toString("binary");
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
};
let cache: { name: string; data: ArrayBuffer; weight: 400 | 500 | 600; style: "normal" | "italic" }[] | null = null;
export function shareFonts() {
  if (!cache)
    cache = [
      { name: "Geist", data: b64(geist400), weight: 400, style: "normal" },
      { name: "Geist", data: b64(geist600), weight: 600, style: "normal" },
      { name: "Geist Mono", data: b64(mono500), weight: 500, style: "normal" },
      { name: "Serif", data: b64(serifItalic), weight: 400, style: "italic" },
    ];
  return cache;
}

export const C = {
  paper: "#FBF8F3",
  ink: "#1C1713",
  muted: "#6E6359",
  night: "#16110E",
  nightCard: "#251E19",
  nightInk: "#F4EDE3",
  nightMuted: "#A89B8D",
  brass: "#EDA62E",
  brassInk: "#20140A",
  witnessed: "#5FBF86",
  witnessedDeep: "#1E7A4E",
  inferred: "#D9932C",
  dusk: "#121430",
  teal: "#0F3036",
  sky: "#E4EEFA",
  blush: "#FDEADB",
  sage: "#E2EFE5",
  lavender: "#ECE8FC",
  linen: "#F3EDE1",
  gold: "#FBD46B",
  lilac: "#D9C9FB",
  aqua: "#B6E3EF",
  coral: "#FDC6AF",
  mint: "#B9E1CD",
  cream: "#FCF8EF",
};
export type Tone = "brass" | "sky" | "blush" | "sage" | "lavender" | "linen" | "night" | "dusk" | "teal";
const GROUND: Record<Tone, { bg: string; glow: string; glow2: string; ink: string; muted: string; dark: boolean }> = {
  brass: { bg: "#FCE9C2", glow: "#F6B24A", glow2: "#FBC3A6", ink: C.ink, muted: "#5E4E3C", dark: false },
  sky: { bg: C.sky, glow: "#9BD3E6", glow2: "#D3C6FA", ink: C.ink, muted: "#4E5966", dark: false },
  blush: { bg: C.blush, glow: "#FCB59A", glow2: "#F6C870", ink: C.ink, muted: "#6A5448", dark: false },
  sage: { bg: C.sage, glow: "#9ED1B4", glow2: "#F7D57A", ink: C.ink, muted: "#4E6155", dark: false },
  lavender: { bg: C.lavender, glow: "#CDB8FA", glow2: "#B4DFEE", ink: C.ink, muted: "#57527A", dark: false },
  linen: { bg: C.linen, glow: "#F8D677", glow2: "#B7E1EC", ink: C.ink, muted: C.muted, dark: false },
  night: { bg: C.night, glow: "#3E5C46", glow2: "#5B3A1E", ink: C.nightInk, muted: C.nightMuted, dark: true },
  dusk: { bg: C.dusk, glow: "#5A3E8A", glow2: "#7A5A22", ink: C.nightInk, muted: "#A8A6C2", dark: true },
  teal: { bg: C.teal, glow: "#2E7A73", glow2: "#7A5A22", ink: C.nightInk, muted: "#9BBDBB", dark: true },
};

const Mark = ({ size = 40 }: { size?: number }) => (
  <div style={{ display: "flex", width: size, height: size, borderRadius: size * 0.28, background: C.brass, alignItems: "center", justifyContent: "center" }}>
    <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24">
      <path fillRule="evenodd" clipRule="evenodd" fill={C.brassInk} d="M6.3 4.5H17.7A2.8 2.8 0 0 1 20.5 7.3V16.7A2.8 2.8 0 0 1 17.7 19.5H6.3A2.8 2.8 0 0 1 3.5 16.7V7.3A2.8 2.8 0 0 1 6.3 4.5ZM4.9 6 12 11.9 19.1 6 19.1 4.5 4.9 4.5Z" />
    </svg>
  </div>
);

function Frame({ tone, site, children, pad = 64 }: { tone: Tone; site?: string; children: ReactNode; pad?: number }) {
  const g = GROUND[tone];
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        position: "relative",
        background: g.bg,
        color: g.ink,
        fontFamily: "Geist",
        overflow: "hidden",
      }}
    >
      <div style={{ position: "absolute", display: "flex", right: -180, top: -220, width: 760, height: 760, borderRadius: 760, background: `radial-gradient(circle, ${g.glow} 0%, transparent 68%)`, opacity: g.dark ? 0.55 : 0.75 }} />
      <div style={{ position: "absolute", display: "flex", left: -220, bottom: -320, width: 720, height: 720, borderRadius: 720, background: `radial-gradient(circle, ${g.glow2} 0%, transparent 68%)`, opacity: g.dark ? 0.35 : 0.5 }} />
      <div style={{ position: "relative", display: "flex", flexDirection: "column", width: "100%", height: "100%", padding: pad }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <Mark />
          <div style={{ display: "flex", fontSize: 30, fontWeight: 600, letterSpacing: -0.6 }}>rootmail</div>
          {site ? (
            <div style={{ display: "flex", marginLeft: 4, fontFamily: "Geist Mono", fontSize: 22, color: g.muted }}>{site}</div>
          ) : null}
        </div>
        {children}
      </div>
    </div>
  );
}

function Headline({ lead, accent, size = 70, color, width = 640 }: { lead: string; accent: string; size?: number; color?: string; width?: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", width, color }}>
      {lead.split("\n").map((line) => (
        <div key={line} style={{ display: "flex", fontSize: size, fontWeight: 600, letterSpacing: -size * 0.035, lineHeight: 1.02 }}>{line}</div>
      ))}
      <div style={{ display: "flex", fontFamily: "Serif", fontStyle: "italic", fontSize: size * 1.06, letterSpacing: -size * 0.01, lineHeight: 1.05, marginTop: 4 }}>{accent}</div>
    </div>
  );
}

type Stop = { name: string; state: "witnessed" | "inferred" | "unknown" };
function StationLine({ stops, dark, width = 600 }: { stops: Stop[]; dark: boolean; width?: number }) {
  const solid = dark ? C.witnessed : C.witnessedDeep;
  const ink = dark ? C.nightInk : C.ink;
  const dim = dark ? "#4B4038" : "#CFC6BA";
  const gapW = width / (stops.length - 1);
  return (
    <div style={{ display: "flex", position: "relative", width: width + 60, height: 70, marginLeft: -30 }}>
      <div style={{ position: "absolute", display: "flex", left: 30, top: 14, width: width, height: 4, borderRadius: 4, background: dim }} />
      <div
        style={{
          position: "absolute",
          display: "flex",
          left: 30,
          top: 14,
          width: gapW * stops.filter((s) => s.state !== "unknown").length - gapW,
          height: 4,
          borderRadius: 4,
          background: solid,
        }}
      />
      {stops.map((s, i) => (
        <div key={s.name} style={{ position: "absolute", left: 30 + i * gapW - 60, top: 0, width: 120, display: "flex", flexDirection: "column", alignItems: "center" }}>
          <div
            style={{
              display: "flex",
              width: 32,
              height: 32,
              borderRadius: 32,
              background: s.state === "witnessed" ? solid : dark ? C.night : C.paper,
              border: s.state === "inferred" ? `4px solid ${ink}` : s.state === "unknown" ? `4px solid ${dim}` : `4px solid ${solid}`,
            }}
          />
          <div style={{ display: "flex", marginTop: 10, fontSize: 20, fontWeight: 600, color: s.state === "unknown" ? (dark ? C.nightMuted : C.muted) : ink }}>{s.name}</div>
        </div>
      ))}
    </div>
  );
}

const Domain = ({ text, color }: { text: string; color: string }) => (
  <div style={{ display: "flex", position: "absolute", left: 64, bottom: 52, fontFamily: "Geist Mono", fontSize: 22, color }}>{text}</div>
);

/* ─── rootmail.io ─────────────────────────────────────────────────────── */
export function homeCard() {
  return (
    <Frame tone="night">
      <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 44 }}>
          <Headline lead="Send email for every customer." accent="See what happens to each." size={50} width={700} />
          <StationLine
            dark
            width={500}
            stops={[
              { name: "Sent", state: "witnessed" },
              { name: "Delivered", state: "witnessed" },
              { name: "Opened", state: "inferred" },
              { name: "Replied", state: "witnessed" },
            ]}
          />
        </div>
        <div style={{ display: "flex", flexDirection: "column", width: 330, padding: 26, borderRadius: 30, background: C.cream, color: C.ink, transform: "rotate(3deg)", boxShadow: "0 40px 80px -30px rgba(0,0,0,0.7)" }}>
          <div style={{ display: "flex", fontFamily: "Geist Mono", fontSize: 18, color: C.muted }}>Order #4821 confirmed</div>
          <div style={{ display: "flex", marginTop: 14, fontSize: 26, fontWeight: 600, letterSpacing: -0.5 }}>Ana replied:</div>
          <div style={{ display: "flex", marginTop: 6, fontSize: 24, lineHeight: 1.3, color: "#3A322B" }}>Can I collect it on Friday instead?</div>
          <div style={{ display: "flex", marginTop: 22, alignItems: "center", gap: 10 }}>
            <div style={{ display: "flex", width: 14, height: 14, borderRadius: 14, background: C.witnessedDeep }} />
            <div style={{ display: "flex", fontSize: 19, color: C.muted }}>In your inbox, threaded</div>
          </div>
        </div>
      </div>
      <Domain text="rootmail.io" color={C.nightMuted} />
    </Frame>
  );
}

/* ─── rootmail.io/pricing ─────────────────────────────────────────────── */
export function pricingCard(things: { name: string; free: string; then: string }[]) {
  const tiles = [C.gold, C.lilac, C.aqua];
  return (
    <Frame tone="linen">
      <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center", gap: 40 }}>
        <Headline lead="You pay for three things." accent="The rest is yours." size={62} width={1000} />
        <div style={{ display: "flex", gap: 20 }}>
          {things.slice(0, 3).map((t, i) => (
            <div
              key={t.name}
              style={{
                display: "flex",
                flexDirection: "column",
                width: 340,
                padding: 26,
                borderRadius: 30,
                background: tiles[i],
                transform: `rotate(${[-2, 1.5, -1][i]}deg) translateY(${[0, -10, 4][i]}px)`,
                boxShadow: "0 24px 50px -28px rgba(40,25,10,0.5)",
              }}
            >
              <div style={{ display: "flex", fontSize: 34, fontWeight: 600, letterSpacing: -0.8 }}>{t.name}</div>
              <div style={{ display: "flex", marginTop: 10, fontSize: 26, fontWeight: 600 }}>{t.free}</div>
              <div style={{ display: "flex", marginTop: 2, fontSize: 22, color: "#4A3F35" }}>{t.then}</div>
            </div>
          ))}
        </div>
      </div>
    </Frame>
  );
}

/* ─── rootmail.io/beta ────────────────────────────────────────────────── */
export function betaCard({ seatsLeft, seats }: { seatsLeft?: number; seats?: number }) {
  return (
    <Frame tone="brass">
      <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "space-between" }}>
        <Headline lead="The open beta." accent="Come and send with us." size={66} width={640} />
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 360, padding: "34px 28px", borderRadius: 34, background: C.cream, boxShadow: "0 30px 60px -30px rgba(60,30,0,0.45)" }}>
          <div style={{ display: "flex", fontSize: 22, color: C.muted }}>Free while it lasts</div>
          {seats ? (
            <div style={{ display: "flex", alignItems: "baseline", marginTop: 10 }}>
              <div style={{ display: "flex", fontSize: 120, fontWeight: 600, letterSpacing: -5, lineHeight: 1 }}>{String(seatsLeft ?? seats)}</div>
              <div style={{ display: "flex", fontSize: 40, color: C.muted, marginLeft: 8 }}>{`of ${seats}`}</div>
            </div>
          ) : (
            <div style={{ display: "flex", fontSize: 64, fontWeight: 600, marginTop: 10 }}>No card</div>
          )}
          <div style={{ display: "flex", fontSize: 22, marginTop: 6 }}>{seats ? "tester seats left" : "every feature on"}</div>
        </div>
      </div>
    </Frame>
  );
}

/* ─── any other page: its own title on its section's ground ───────────── */
export function pageCard({ kicker, lead, accent, tone = "linen", site, domain, figure, width }: { kicker: string; lead: string; accent?: string; tone?: Tone; site?: string; domain?: string; figure?: ReactNode; width?: number }) {
  const g = GROUND[tone];
  const w = width ?? (figure ? 640 : 1000);
  return (
    <Frame tone={tone} site={site}>
      <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <div style={{ display: "flex", fontFamily: "Geist Mono", fontSize: 24, color: g.muted, marginBottom: 22 }}>{kicker}</div>
          {accent ? (
            <Headline lead={lead} accent={accent} size={figure ? 58 : 76} width={w} />
          ) : (
            <div style={{ display: "flex", fontSize: figure ? 68 : 84, fontWeight: 600, letterSpacing: -3, lineHeight: 1.02, maxWidth: w }}>{lead}</div>
          )}
        </div>
        {figure ?? null}
      </div>
      {domain ? <Domain text={domain} color={g.muted} /> : null}
    </Frame>
  );
}

/* Small pictures for the page cards: each page shows the thing it is about. */
const Paper = ({ children, w = 400, rotate = 0, dark = false }: { children: ReactNode; w?: number; rotate?: number; dark?: boolean }) => (
  <div
    style={{
      display: "flex",
      flexDirection: "column",
      width: w,
      padding: "24px 26px",
      gap: 14,
      borderRadius: 28,
      background: dark ? "#1E1A16" : "#FFFDF9",
      color: dark ? C.nightInk : C.ink,
      boxShadow: dark ? "0 40px 80px -30px rgba(0,0,0,0.8)" : "0 34px 70px -30px rgba(60,40,20,0.45)",
      transform: rotate ? `rotate(${rotate}deg)` : undefined,
    }}
  >
    {children}
  </div>
);
const Dot = ({ c }: { c: string }) => <div style={{ display: "flex", width: 14, height: 14, borderRadius: 14, background: c }} />;
const Row = ({ left, right, c, mono = true }: { left: string; right: string; c?: string; mono?: boolean }) => (
  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
    <div style={{ display: "flex", alignItems: "center", gap: 12, fontFamily: mono ? "Geist Mono" : "Geist", fontSize: 21 }}>
      {c ? <Dot c={c} /> : null}
      {left}
    </div>
    <div style={{ display: "flex", fontSize: 19, opacity: 0.7 }}>{right}</div>
  </div>
);

/** About: the record nobody kept, kept. */
export const custodyFigure = () => (
  <Paper dark w={380} rotate={2}>
    <div style={{ display: "flex", fontFamily: "Geist Mono", fontSize: 17, color: C.nightMuted }}>msg_7kq2v9xw3h</div>
    <Row left="sent" right="09:41:02" c={C.witnessed} />
    <Row left="delivered" right="09:41:04" c={C.witnessed} />
    <Row left="opened" right="a guess" c={C.inferred} />
    <Row left="replied" right="10:12:47" c={C.witnessed} />
    <div style={{ display: "flex", alignSelf: "flex-end", padding: "6px 14px", borderRadius: 999, border: `2px solid ${C.brass}`, color: C.brass, fontSize: 17, fontWeight: 600 }}>Sealed</div>
  </Paper>
);

/** Check: what public DNS says, including the record that does nothing. */
export const dnsFigure = () => (
  <Paper w={390} rotate={-2}>
    <div style={{ display: "flex", fontFamily: "Geist Mono", fontSize: 18, color: C.muted }}>yourdomain.com</div>
    <Row left="SPF" right="found" c={C.witnessedDeep} />
    <Row left="DKIM" right="found" c={C.witnessedDeep} />
    <Row left="DMARC" right="p=none, doing nothing" c={C.inferred} />
    <Row left="BIMI" right="not set" c="#CFC6BA" />
  </Paper>
);

/** Changelog: dated entries, newest first. */
export const datedFigure = (items: { date: string; text: string }[]) => (
  <Paper w={400} rotate={2}>
    {items.slice(0, 3).map((it, i) => (
      <div key={i} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <div style={{ display: "flex", fontFamily: "Geist Mono", fontSize: 16, color: C.muted }}>{it.date}</div>
        <div style={{ display: "flex", fontSize: 22, fontWeight: 600, lineHeight: 1.15 }}>{it.text}</div>
      </div>
    ))}
  </Paper>
);

/** A short stack of chips: contact topics, legal documents. */
export const chipsFigure = (chips: string[], active = 0) => (
  <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 14, width: 380 }}>
    {chips.map((c, i) => (
      <div
        key={c}
        style={{
          display: "flex",
          padding: "14px 26px",
          borderRadius: 999,
          fontSize: 26,
          fontWeight: 600,
          background: i === active ? C.ink : "#FFFDF9",
          color: i === active ? "#FFFDF9" : C.ink,
          boxShadow: "0 20px 40px -22px rgba(60,40,20,0.5)",
          marginRight: i % 2 ? 0 : 36,
        }}
      >
        {c}
      </div>
    ))}
  </div>
);

/* ─── developers.rootmail.io ──────────────────────────────────────────── */
export function devHomeCard() {
  const tok = (t: string, c: string) => <span style={{ color: c }}>{t}</span>;
  const lines: ReactNode[] = [
    [tok("await ", "#C9A6F2"), tok("fetch(", "#F1C27D")],
    [tok('  "https://api.rootmail.io/v1/messages"', "#9FD6B4")],
    [tok("  method: ", C.nightInk), tok('"POST"', "#9FD6B4")],
    [tok("  body: { to, subject, html }", C.nightInk)],
    [tok(");", C.nightInk)],
  ];
  return (
    <Frame tone="dusk" site="developers">
      <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 40 }}>
          <Headline lead="One request in." accent="Every step back." size={70} width={520} />
          <StationLine
            dark
            width={420}
            stops={[
              { name: "Sent", state: "witnessed" },
              { name: "Delivered", state: "witnessed" },
              { name: "Opened", state: "inferred" },
              { name: "Replied", state: "witnessed" },
            ]}
          />
        </div>
        <div style={{ display: "flex", flexDirection: "column", width: 500, borderRadius: 28, background: "#0E0C0A", boxShadow: "0 40px 80px -30px rgba(0,0,0,0.8)", overflow: "hidden" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 22px", background: "#1A1714" }}>
            <div style={{ display: "flex", fontFamily: "Geist Mono", fontSize: 18, color: C.nightMuted }}>send.ts</div>
            <div style={{ display: "flex", padding: "6px 16px", borderRadius: 999, background: C.brass, color: C.brassInk, fontSize: 18, fontWeight: 600 }}>Run</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", padding: "18px 22px", gap: 6, fontFamily: "Geist Mono", fontSize: 20 }}>
            {lines.map((l, i) => (
              <div key={i} style={{ display: "flex", whiteSpace: "pre" }}>{l}</div>
            ))}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, margin: "0 22px 22px", padding: "12px 16px", borderRadius: 14, background: "#1F2A22" }}>
            <div style={{ display: "flex", width: 14, height: 14, borderRadius: 14, background: C.witnessed }} />
            <div style={{ display: "flex", fontFamily: "Geist Mono", fontSize: 20, color: C.nightInk }}>202 Accepted · msg_7kq2v9xw3h</div>
          </div>
        </div>
      </div>
    </Frame>
  );
}

/* ─── developers docs ─────────────────────────────────────────────────── */
export function docCard({ section, title, summary, method, path, tone = "linen" }: { section?: string; title: string; summary?: string; method?: string; path?: string; tone?: Tone }) {
  const g = GROUND[tone];
  return (
    <Frame tone={tone} site="developers">
      <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center" }}>
        <div style={{ display: "flex", fontFamily: "Geist Mono", fontSize: 24, color: g.muted }}>{section ? `Docs · ${section}` : "Docs"}</div>
        <div style={{ display: "flex", marginTop: 16, fontSize: 92, fontWeight: 600, letterSpacing: -3.5, lineHeight: 1 }}>{title}</div>
        {summary ? <div style={{ display: "flex", marginTop: 20, fontSize: 30, lineHeight: 1.3, color: g.muted, maxWidth: 980 }}>{summary}</div> : null}
        {path ? (
          <div style={{ display: "flex", alignSelf: "flex-start", alignItems: "center", gap: 14, marginTop: 34, padding: "12px 20px 12px 12px", borderRadius: 999, background: "#FFFFFF", boxShadow: "0 16px 36px -22px rgba(40,25,10,0.5)" }}>
            {method ? <div style={{ display: "flex", padding: "6px 14px", borderRadius: 999, background: method === "GET" ? "#FFFFFF" : C.ink, border: method === "GET" ? "2px solid #CFC6BA" : "2px solid transparent", color: method === "GET" ? C.muted : "#FFFFFF", fontFamily: "Geist Mono", fontSize: 20 }}>{method}</div> : null}
            <div style={{ display: "flex", fontFamily: "Geist Mono", fontSize: 24, color: C.ink }}>{path}</div>
          </div>
        ) : null}
      </div>
    </Frame>
  );
}

/* ─── app.rootmail.io: the dashboard, in an iPhone ────────────────────── */
export function dashboardCard({ mode }: { mode: "login" | "signup" }) {
  const W = 262;
  const H = 520;
  return (
    <Frame tone={mode === "signup" ? "brass" : "night"}>
      <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          {mode === "signup" ? (
            <Headline lead="Start sending today." accent="Free, with no card." size={64} width={600} />
          ) : (
            <Headline lead="Everything you send," accent="in one place." size={60} width={600} />
          )}
          <div style={{ display: "flex", fontFamily: "Geist Mono", fontSize: 22, color: mode === "signup" ? "#5E4E3C" : C.nightMuted }}>app.rootmail.io</div>
        </div>
        {/* The phone: a dark bezel, the dashboard's home inside, the glass tab bar. */}
        <div style={{ display: "flex", position: "absolute", right: 90, top: -64, width: W + 22, height: H + 22, padding: 11, borderRadius: 64, background: "#0B0A09", boxShadow: "0 50px 90px -30px rgba(0,0,0,0.65)", transform: "rotate(-4deg)" }}>
          <div style={{ display: "flex", flexDirection: "column", position: "relative", width: W, height: H, borderRadius: 54, background: "#17120F", overflow: "hidden", padding: "20px 16px" }}>
            <div style={{ display: "flex", alignSelf: "center", width: 96, height: 28, borderRadius: 20, background: "#000" }} />
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 14, padding: "10px 12px", borderRadius: 22, background: "rgba(255,255,255,0.08)" }}>
              <Mark size={26} />
              <div style={{ display: "flex", fontSize: 13, color: C.nightMuted }}>Production</div>
              <div style={{ display: "flex", width: 26, height: 26, borderRadius: 26, background: "#3A2F27" }} />
            </div>
            <div style={{ display: "flex", flexDirection: "column", marginTop: 14, padding: 16, borderRadius: 22, background: "linear-gradient(160deg, #4A3416, #241C16)" }}>
              <div style={{ display: "flex", fontSize: 12, color: C.brass, fontFamily: "Geist Mono" }}>HOME</div>
              <div style={{ display: "flex", marginTop: 8, fontSize: 24, fontWeight: 600, color: C.nightInk }}>Good morning,</div>
              <div style={{ display: "flex", fontFamily: "Serif", fontStyle: "italic", fontSize: 26, color: C.nightInk }}>Ada.</div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
              {[
                ["Order #4821", "Delivered"],
                ["Password reset", "Delivered"],
                ["March update", "Opened"],
              ].map(([a, s]) => (
                <div key={a} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 14px", borderRadius: 16, background: "#251E19" }}>
                  <div style={{ display: "flex", fontSize: 15, color: C.nightInk }}>{a}</div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <div style={{ display: "flex", width: 10, height: 10, borderRadius: 10, background: s === "Opened" ? "transparent" : C.witnessed, border: s === "Opened" ? `2px solid ${C.nightInk}` : "none" }} />
                    <div style={{ display: "flex", fontSize: 13, color: C.nightMuted }}>{s}</div>
                  </div>
                </div>
              ))}
            </div>
            <div style={{ display: "flex", position: "absolute", left: 16, right: 16, bottom: 22, alignItems: "center", justifyContent: "space-between", padding: "10px 18px", borderRadius: 999, background: "rgba(255,255,255,0.14)", border: "1px solid rgba(255,255,255,0.18)" }}>
              {["Home", "Inbox", "Send", "People", "More"].map((t, i) => (
                <div key={t} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                  <div style={{ display: "flex", width: i === 2 ? 26 : 18, height: i === 2 ? 26 : 18, borderRadius: 26, background: i === 0 ? C.brass : i === 2 ? C.nightInk : "rgba(255,255,255,0.4)" }} />
                  <div style={{ display: "flex", fontSize: 10, color: i === 0 ? C.nightInk : C.nightMuted }}>{t}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </Frame>
  );
}
