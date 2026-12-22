# Rootmail redesign: audit and direction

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

## 3. What we take from heypascal.me

- **Headline type:** a strong geometric sans with one phrase set in an italic
  serif ("Send your business's email. *See what happens next.*").
- **Ink pill buttons** with an arrow in a disc for the primary action.
- **Tilted, colour-blocked cards** for "who it's for".

Rootmail is not a copy of heypascal. It has no eyebrow labels with rules, no
plum band and no tagline line over the hero.

## 4. What we take from Wispr Flow and T3 Code (inspiration only)

- **The product is tried, not described.** The hero holds a small, honest
  sandbox: pick an email, change the name, press send, and watch each step
  arrive in plain words with whether it is confirmed or a guess, and the
  email land on a phone. Nothing is sent.
- **Before and after side by side** (Wispr's keyboard versus voice): the same
  email on an ordinary Tuesday, the usual way and the Rootmail way.
- **Text that does something** (T3 Code): sentences with tappable chips and
  icons that change the preview beside them; small controls (a domain box, an
  unsubscribe toggle, list thresholds, a reply) that show how Rootmail behaves.
- **Depth behind text:** dotted grounds, warm light, floating icon tiles that
  lean towards the pointer on desktop, tilted postcards.
- **Italic emphasis** in section headings, a quiet split FAQ, one dark band.

No branding, artwork, wording or assets from these sites are copied.

## 4a. Lessons studied, December 2026 (second pass)

Taken from looking at each site page by page at 1440px, and from what the best
product sites have in common. Each lesson is written as the rule we follow, not
as a copy of the source.

**From Wispr Flow**

- *Show the transformation, not the feature.* Its hero turns rambling speech
  into clean text in front of you. Ours turns provider jargon ("250 OK",
  "5.1.1 bounce") into plain sentences: messy in, clear out.
- *Contrast at display size.* "45 wpm" against "220 wpm" says the whole
  pitch in two numbers. When we compare, we compare one thing, big.
- *Full-bleed colour sheets with big rounded ends* break the page into
  chapters; the cream ground between them is rest. One or two per page.
- *A bento of tiny working demos* ("built around how you work"): each tile
  is a control you can touch plus one caption, never a paragraph.
- *Split FAQ:* questions in a column, the answer beside them, so reading one
  doesn't push the rest away.

**From T3 Code**

- *Sentences that contain things.* Names, machines and models sit inside the
  sentence as chips with icons; the sentence is the interface.
- *Staggered two-line headlines* (the second line indented) give a big
  heading rhythm without a second typeface.
- *Scroll tells a story:* one action propagates step by step down the page.
- *Dim most of a long quote and light the key phrases* so a skim still lands.

**From heypascal.me**

- *The name, signed big, at the end*, with one small colour accent.
- *Every card has a job:* a label, a claim, and somewhere to go.
- *Small, real interactive examples inside cards* (try it here) beat
  screenshots of the product.

**From the best product sites generally**

- Every section answers one question a visitor actually has, and lets them
  touch the answer. A section that can't be touched or acted on earns its
  place only if it's short.
- The page gets denser in proof as it goes down: try it, see it work, see
  the price for you, see the details.
- Speed is a design feature: no section may cost a phone more than a few
  tens of milliseconds of main-thread time.

## 5. Direction

A warm, light, very legible product that people understand by pressing it.

- **Type.** Geist (SIL OFL 1.1, self-hosted, variable) for headlines, UI and
  figures; Instrument Serif italic only as an accent inside headlines; Geist
  Mono for ids, timestamps and recorded values. Headlines 600 weight, tight
  tracking.
- **Colour.** Light: warm white canvas, white cards, near-black ink, brass for
  brand and focus, sage as the soft second tint, and warm ink as the one dark
  band. Dark: warm charcoal, lifted cards, cream ink, the same brass. State
  colours (witnessed, acted, stopped) keep their meaning.
- **Controls.** Primary actions are ink pills (cream on dark), secondary is an
  outlined pill, brass marks links and focus. Inputs are rounded with a brass
  focus ring.
- **Surfaces.** Cards are white with a hairline ring and a soft shadow, lift on
  hover and press in on click. One dark band per page at most.
- **Motion.** 100ms for interaction, 700ms for narrative, a slow float on hero
  tiles. Reduced motion shows every end state at once; nothing waits on
  animation to be readable.
- **Onboarding and the dashboard** follow the same rules without changing what
  pages exist or where they live: the address step shows the newsletter footer
  it fills in, empty lists show the shape of what will arrive, and sign-in pages
  sit beside a warm ink panel.
- **Responsive rules.** Phone first: one column, 44px touch targets, the call
  to action above the fold, decorative tiles hidden. Tablet: paired content in
  two columns. Desktop: up to 1200px content.
- **Performance budget.** Mobile Lighthouse performance 90+ on the homepage,
  pricing and sign-in; LCP under 2.5s on a fast connection, CLS under 0.05.
  Sections below the first screen use `content-visibility: auto`; the
  homepage shows pricing as two numbers and leaves the calculators to
  `/pricing`.

## 5a. The dashboard menu

The console menu is built around what people come to do, in order: Home (where
things stand), Inbox (people waiting on an answer, with a count you can bring to
zero), Send (Messages, Campaigns, Sequences, Templates), People (Audience) and
Results (Analytics, Deliverability, Proof & compliance). The workspace group and
Developers fold away and open themselves when you are inside them. The assistant
is a top bar control beside Search, because it answers questions about any page.

On phones a floating liquid-glass tab bar carries Home, Inbox, Send, People and
More: a translucent, blurred pill with a bright rim, so the page shows through it.
It adapts to scrolling the way iOS tab bars do. Scrolling down to read, it shrinks
to the one button for the page you are on and the others slide away; scrolling
up, reaching the top or bottom, or tapping the small pill opens it again. Only
opacity, transform and width move, and with reduced motion it changes without
animating.

On phones the whole dashboard behaves like an app. The header is one floating
glass row padded for the notch: the mark, the workspace, the bell and you. Each
page opens on a large title, and once it scrolls under the header its name
takes over the middle of the bar. Search sits in its own glass circle beside
the tab bar, the assistant and the light/dark switch sit at the top of the More
sheet, and every dropdown (workspace, account, client, New) rises from the
bottom as a sheet instead. Buttons answer a touch with a small press. A web app
manifest lets people add the dashboard to their home screen and open it full
screen, straight to Home.
More opens the whole menu as a sheet with the same groups as the sidebar. The
Help & chat launcher sits above the bar and shrinks to its icon. No page was
removed; every old address still works.

## 6. How it is checked

`.github/workflows/ui-screens.yml` screenshots every public page, the sign-in
pages, the main signed-in screens and the developer docs at 390, 820 and 1440
in light and dark on every pull request that touches a web app or the design
package, flags horizontal overflow, and runs mobile Lighthouse on the landing
pages.
