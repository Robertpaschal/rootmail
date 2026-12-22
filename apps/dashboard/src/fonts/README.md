# Self-hosted fonts

Committed so `next build` never fetches from fonts.googleapis.com or
fonts.gstatic.com. The `.woff2` files are byte-for-byte the files
`next/font/google` downloaded and shipped for this app's previous config
(Next 15.5.19, built at main cbebafe), so rendering is unchanged.

| Family | Files | Axes / weights used |
| --- | --- | --- |
| Instrument Serif | `InstrumentSerif-{latin,latin-ext}-{normal,italic}.woff2` | 400 roman and italic (from @fontsource/instrument-serif 5.x, SIL OFL 1.1) |
| Geist | `Geist-{latin,latin-ext}.woff2` | variable: wght 100–900 (subset from the `geist` npm package 1.10.0, SIL OFL 1.1) |
| Geist Mono | `GeistMono-{latin,latin-ext}.woff2` | variable: wght 100–900 (same package and licence) |

- `../app/layout.tsx` loads the latin files with `next/font/local` (preloaded,
  same CSS variables `--font-instrument-serif`, `--font-geist`, `--font-geist-mono`,
  `display: "swap"`), exactly as `subsets: ["latin"]` did before.
- `fonts.css` declares the other subsets (not preloaded, same unicode-ranges
  as Google served) and the metric-adjusted fallback faces with the values
  `next/font/google` generated.

## Licences

All three families are under the SIL Open Font License 1.1, which allows
redistribution and bundling with software provided the licence travels with
the fonts. The licence text for each is alongside: `OFL-InstrumentSerif.txt`,
`OFL-Geist.txt` (covers Geist and Geist Mono) (from github.com/google/fonts,
`ofl/<family>/OFL.txt`).

## Updating

To refresh from Google Fonts, temporarily switch layout.tsx back to
`next/font/google` with the same options, build, and copy the files from
`.next/static/media` (match them via the built CSS's unicode-ranges).
