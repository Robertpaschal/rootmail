import { ImageResponse } from "next/og";

/**
 * Home-screen icons for the web app manifest. Phones and Chrome ask for PNGs
 * at 192 and 512, and Android crops a "maskable" icon to its own shape, so
 * that one is the brass ground edge to edge with the envelope inside the
 * safe zone. Drawn from the same envelope path as icon.svg.
 */
const PATH =
  "M6.3 4.5H17.7A2.8 2.8 0 0 1 20.5 7.3V16.7A2.8 2.8 0 0 1 17.7 19.5H6.3A2.8 2.8 0 0 1 3.5 16.7V7.3A2.8 2.8 0 0 1 6.3 4.5ZM4.9 6 12 11.9 19.1 6 19.1 4.5 4.9 4.5Z";
const VARIANTS: Record<string, { size: number; mark: number; radius: number }> = {
  "192.png": { size: 192, mark: 0.78, radius: 0.25 },
  "512.png": { size: 512, mark: 0.78, radius: 0.25 },
  "maskable-512.png": { size: 512, mark: 0.56, radius: 0 },
};

export const dynamic = "force-static";
export function generateStaticParams() {
  return Object.keys(VARIANTS).map((variant) => ({ variant }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ variant: string }> }) {
  const v = VARIANTS[(await params).variant];
  if (!v) return new Response("Not found", { status: 404 });
  const m = Math.round(v.size * v.mark);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#E1A847",
          borderRadius: v.size * v.radius,
        }}
      >
        <svg width={m} height={m} viewBox="0 0 24 24">
          <path fill="#191410" fillRule="evenodd" clipRule="evenodd" d={PATH} />
        </svg>
      </div>
    ),
    { width: v.size, height: v.size },
  );
}
