# Developer site: creative direction

The design language (`00-PHILOSOPHY.md`, Notion 13) is the atoms: tokens, type,
palette, shapes, motion tiers, the line law, the voice. This page is the DNA
for developers.rootmail.io: the story it tells and how each scene tells it.
Owner's rules (24 Dec 2026): visual storytelling always wins; treat this site
as the main marketing page; show far less code at once.

## The story

**One email, start to finish.** A developer writes one request, presses run,
and watches their own email go out, arrive, get read, get answered and get
sealed, with Rootmail telling their server each step. Every scene is one beat
of that single email's life, so the page reads as one piece, not a feature
list. Code appears only where the reader would type it, short and well set.

## The scenes

| # | Beat | What the reader sees | Kind |
|---|------|----------------------|------|
| 1 | Send | One `fetch` to `POST /v1/messages` (the SDK isn't on npm yet). Press Run: the card folds into an envelope that drops onto the line, and `202 · msg_…` writes itself beside it. | Interactive, plays once in view |
| 2 | Out and in | The envelope travels the line as you scroll: queued, sent, delivered, each node filling solid as the provider confirms it. Beside it, the reader's server takes `message.sent` and `message.delivered` as small arrivals. | Scroll-scrubbed, pinned |
| 3 | Read, maybe | A hollow node for opened, with "a guess: a tracking pixel loaded". The line law, shown rather than explained. | Part of scene 2 |
| 4 | Answered | The reply climbs back up the line into a thread; the server takes `message.received`. | Part of scene 2 |
| 5 | Retry safe | A button you can press again and again with the same key: requests count up, messages stay at one. | Interactive |
| 6 | For your clients | One account, branches to client domains, each with its own reputation and do-not-send list. | Still with a settle on arrival |
| 7 | Sealed | The record settles, the seal comes down, and the hash line checks out. | Scroll arrival |
| 8 | Start | The install line, Get an API key, and the free plan and beta limit stated plainly. No empty gap, one card standing off its ground. | Still |

## Rules for this site

- Every scene is drawn in code (HTML, CSS, SVG), transform and opacity only,
  light enough for an iPhone; scenes animate only while on screen; reduced
  motion shows every scene's finished state.
- Each scene makes one point. No endpoint lists or long samples on the home
  page; the docs pages carry the full samples, set with the same care.
- Every claim is true today: the call is the real `POST /v1/messages`,
  the events are the real webhook names, opened is drawn as inferred, and
  the free line states the beta limit.
- Custom video (Google Flow or the best model available) is welcome for the
  hero later, if it beats the coded scene; it needs the owner's sign-in and a
  still for reduced motion.

## Per width

- Phone: one column; the run card's code is set in short lines so nothing
  wraps mid-word; the line's five stops fit 390pt; the three doors into the
  docs are a row you swipe, each card snapping into place; the close is one
  card standing off the page with the action and the honest limits.
- Desktop: the headline and the run card share the first screen; the journey
  holds the line on the left and the reader's server on the right; retry and
  clients sit side by side; the seal lands on the record at the right.
