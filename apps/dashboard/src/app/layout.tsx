import type { Metadata, Viewport } from "next";
// Self-hosted (src/fonts, SIL OFL 1.1) so builds never fetch from Google.
import localFont from "next/font/local";
import "../fonts/fonts.css";
import "./globals.css";
import { KeepTypedHost } from "@/components/app/keep-typed-host";
import { Toaster } from "@/components/ui/sonner";
import { MotionPreferences } from "@/components/app/motion";

// §14: Geist carries headlines, UI and every figure; Instrument Serif italic is
// only an accent inside headlines; Geist Mono marks ids, timestamps and recorded values.
// See docs/design/00-PHILOSOPHY.md for the owner-approved type roles.
// Self-hosted copies of the Google Fonts files (see src/fonts/README.md).
// next/font/local loads and preloads the latin subset; ../fonts/fonts.css adds
// the other subsets and the metric-adjusted fallbacks named in `fallback`.
// next/font needs literal options, so the latin unicode-range is repeated.
const display = localFont({
  src: [
    { path: "../fonts/InstrumentSerif-latin-italic.woff2", weight: "400", style: "italic" },
  ],
  variable: "--font-instrument-serif",
  display: "swap",
  fallback: ["rootmail Instrument Serif Subsets", "rootmail Instrument Serif Fallback"],
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
});
const sans = localFont({
  src: "../fonts/Geist-latin.woff2",
  weight: "100 900",
  style: "normal",
  variable: "--font-geist",
  display: "swap",
  fallback: ["rootmail Geist Subsets", "rootmail Geist Fallback"],
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2190-2193, U+2197, U+2212, U+2215, U+2713, U+FEFF, U+FFFD",
    },
  ],
});
const mono = localFont({
  src: "../fonts/GeistMono-latin.woff2",
  weight: "100 900",
  style: "normal",
  variable: "--font-geist-mono",
  display: "swap",
  // Ids and timestamps sit below the fold or inside product frames, so the
  // mono face is not worth a preload on first paint.
  preload: false,
  fallback: ["rootmail Geist Mono Subsets", "rootmail Geist Mono Fallback"],
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2190-2193, U+2197, U+2212, U+2215, U+2713, U+FEFF, U+FFFD",
    },
  ],
});



/** Edge to edge on phones (the header and tab bar pad for the notch and home
 * indicator themselves), and the browser chrome tinted to the page. */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f5f0" },
    { media: "(prefers-color-scheme: dark)", color: "#121110" },
  ],
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.DASHBOARD_URL?.trim() || "https://app.rootmail.io"),
  applicationName: "rootmail",
  appleWebApp: { capable: true, title: "rootmail", statusBarStyle: "black-translucent" },
  title: {
    default: "rootmail",
    template: "%s · rootmail",
  },
  description: "Send your business's email from your own address and see what happened to every one.",
  openGraph: { siteName: "rootmail", type: "website", locale: "en" },
  twitter: { card: "summary_large_image" },
  // Signed-in pages and one-off flows stay out of search; sign in and sign
  // up opt back in on their own pages.
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`console-ui ${display.variable} ${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        {/* Apply the saved/system theme before paint to avoid a flash. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme:dark)').matches))document.documentElement.classList.add('dark')}catch(e){}",
          }}
        />
      </head>
      <body className="min-h-screen bg-background font-sans antialiased">
        <MotionPreferences>
          {children}
          <Toaster />
          <KeepTypedHost />
        </MotionPreferences>
      </body>
    </html>
  );
}
