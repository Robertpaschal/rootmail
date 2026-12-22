# Rootmail redesign: audit and direction (December 2026)

**Owner request, 22 December 2026:** a thorough overhaul of the whole UI for
desktop, tablet and phone, held to the polish of products like Wispr Flow;
fonts that are plainly usable and pleasant (heypascal.me and wisprflow.ai as
references); every visual and interaction tool that genuinely lifts the
product; fast loading; one product designed end to end, keeping what already
works in Rootmail and borrowing what works in heypascal.me and Wispr Flow.

This file records what was kept, what was borrowed and the direction that
followed. `00-PHILOSOPHY.md` §14 is the binding summary. The two standing
rules are untouched: dashboard information architecture does not change inside
a visual pass, and the four-state line (solid, hollow, dotted, severed) is a
rendering law.

## 1. Audit of the site before the redesign

Measured on rootmail.io at 1440, 820 and 390 pixels wide, light and dark.

- **Type.** Headlines were Instrument Serif set roman at display size: a narrow,
  tall face with a small x-height. At 4.75rem it reads as condensed and old
  fashioned, and a one-weight serif cannot carry emphasis. The owner's
  complaint ("kind of weird") is about this.
- **Colour.** Four warm grounds (paper, linen, brass, inked board) whose steps
  were tuned by hand per section. The result is a page of tans and browns with
  mustard buttons: muddy in light, brown-on-brown in dark, and the brass button
  competes with the brass logo, brass bands and brass links.
- **Surfaces.** Records are tan wells set in JetBrains Mono, so the most
  important product moment on the page (the message line) sits in the least
  inviting box on it.
- **Density.** The homepage runs eleven sections with long paragraphs. The
  story is right (it was rewritten for comprehension in September); the
  presentation gives it no air.
- **Responsiveness.** Works, but phone layouts are long stacks of the same
  slab, and the hero deck pushes the call to action below the fold.

## 2. What we keep and refine from current Rootmail

- **The line.** Solid, hollow, dotted, severed is the most distinctive thing
  Rootmail owns and it is honest. It becomes the hero's moving picture: drawn
  on load (transform only, readable with animation off), stations as clean
  nodes, the inferred station visibly hollow.
- **The hero's four example records** and the scrubbable timeline. Same
  content, set in a real product window instead of a tan well.
- **The interactive demos** (dirty-list simulator, threshold ladder, the
  seal). Restyled, not removed.
- **Warmth.** No cold grey. The canvas stays warm, just much lighter and
  cleaner.
- **Brass as the brand colour.** It stays in the logo, highlights and focus,
  and stops being the colour of every button.
- **The floating nav island and the beta strip.** Kept, made lighter.
- **The dark console rail** in the dashboard. Kept as a near-black ink rail
  instead of espresso brown.
- **Copy.** The September story order and the honesty rules stay. Words are
  edited only where layout needs it.

## 3. What we bring over from heypascal.me

- **Headline type:** a strong geometric sans for the headline with one word or
  phrase set in an italic serif ("Send your business's email, *and know what
  happened.*"). It is the owner's own type taste and it reads instantly.
- **Ink pill buttons** with an arrow in a circle for the primary action.
- **Colour-blocked, slightly tilted cards** for the three ways into the product
  and for "who it's for".
- **Eyebrow labels with a short rule** in front, in small caps tracking.
- **Numbered story steps** (`01 / 03`) for walk-throughs.
- **A soft gradient ground** with faint orbit lines behind the hero.

## 4. What we bring over from Wispr Flow (inspiration only)

- **Air.** Generous section spacing and short lines; one idea per screen.
- **A calm, centred hero** with the product demo directly under the promise.
- **Italic emphasis** in section headings as the house voice.
- **A split FAQ** (questions in a column, answer beside them on desktop,
  accordion on phone).
- **A large, quiet closing call to action** on its own band.
- **Motion with purpose:** small text and line animations that show the
  product working, never decoration, and nothing that hides content.

No branding, artwork, wording or assets from either site are copied.

## 5. Direction

**Name:** Clear ledger. A light, warm, very legible product with one strong
brand colour, ink-black controls and the line as its moving picture.

- **Type.** Geist (SIL OFL 1.1, self-hosted, variable) for headlines, UI and
  figures; Instrument Serif italic only as an accent inside headlines; Geist
  Mono for ids, timestamps and recorded values. Headlines 600 weight, tight
  tracking, leading about 1.02.
- **Colour.** Light: warm white canvas, white raised cards, near-black ink,
  brass for brand and focus, plum as the one inverted band. Dark: warm
  charcoal canvas, lifted cards, cream ink, the same brass. State colours
  (witnessed, acted, stopped) are unchanged in meaning.
- **Controls.** Primary actions are ink pills (cream on dark). Secondary is an
  outlined pill. Brass marks the brand, links and focus.
- **Surfaces.** Two grounds per page plus one plum band and at most one brass
  band. Cards are white with a hairline ring and a soft shadow.
- **Motion.** Two tiers stay (100ms interaction, 700ms narrative), plus hover
  lift on cards, press scale on buttons, line draw and travelling dash.
  Everything respects reduced motion and nothing waits on animation to be
  readable.
- **Responsive rules.** Phone first: one column, 20px gutters, 44px touch
  targets, the call to action above the fold. Tablet: two columns where the
  content is paired. Desktop: 1200px content width, 12-column grid.
- **Performance budget.** Mobile Lighthouse performance 90+ on the homepage,
  pricing and sign-in; LCP under 2.5s; CLS under 0.05; fonts self-hosted,
  latin subset preloaded, two families only.

## 6. How it is checked

`.github/workflows/ui-screens.yml` screenshots every public page, the sign-in
pages, the main signed-in screens and the developer docs at 390, 820 and 1440
in light and dark on every pull request that touches a web app or the design
package, flags horizontal overflow, and runs mobile Lighthouse on the landing
pages.
