/**
 * Content past its card's edge, and text clipped by a box that scrolls.
 *
 * Runs in the page (pass the function to page.evaluate). Two defects the
 * pixel and clip checks miss, both found by eye on 25 Dec:
 *   - a tracker on About ran past the right edge of its card on a phone: the
 *     card does not clip, so nothing was "cut", but "Replied" sat outside it;
 *   - on the dashboard sign-in, the tracker's times were cut off inside a box
 *     that scrolls sideways (overflow-x: auto also clips vertically), which
 *     the clip check skipped because a scrolling box can be scrolled.
 *
 * A card is a box with a radius of 12px or more and a fill or shadow. Content
 * that is meant to sit over a card's edge (a pinned badge, a deliberate
 * overhang) carries data-bleed. `onlyInView` limits the check to what is on
 * screen (the frame check steps the page); otherwise the whole page counts.
 */
function cardEdges(onlyInView) {
  const out = [];
  const vh = innerHeight;
  const name = (el) => {
    const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
    return el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (cls ? "." + cls : "");
  };
  const radius = (cs) => parseFloat(cs.borderTopLeftRadius) || 0;
  const cardCache = new Map();
  const isCard = (el) => {
    if (cardCache.has(el)) return cardCache.get(el);
    const cs = getComputedStyle(el);
    let card = false;
    if (radius(cs) >= 12 && !el.matches("html, body, main, section, header, footer, nav, input, textarea, select, button, a, label, [class*=ground-], .slab, .head-sheet")) {
      const bg = cs.backgroundColor.match(/[\d.]+/g);
      const filled = (bg && (bg.length < 4 || Number(bg[3]) > 0.03)) || cs.backgroundImage !== "none" || cs.boxShadow !== "none";
      const r = el.getBoundingClientRect();
      card = filled && r.width >= 120 && r.height >= 48;
    }
    cardCache.set(el, card);
    return card;
  };
  const shown = (el) => {
    for (let a = el; a && a !== document.body; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return false;
    }
    return true;
  };
  const seen = new Set();
  const push = (msg) => {
    if (!seen.has(msg)) out.push(msg);
    seen.add(msg);
  };
  for (const el of document.querySelectorAll("body *")) {
    const media = el.matches("svg, img, canvas, video");
    const texts = media ? [] : [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
    if (!media && !texts.length) continue;
    if (media && el.parentElement && el.parentElement.closest("svg")) continue;
    if (el.closest("[aria-hidden=true], [data-fold], [data-bleed], script, style, noscript, [data-screens-hidden]")) continue;
    // The body of a closed <details> still has boxes, but nobody sees it.
    const det = el.closest("details:not([open])");
    if (det && !el.closest("summary")) continue;
    if (!shown(el)) continue;
    const label = media ? `<${el.tagName.toLowerCase()}>` : `"${texts[0].textContent.trim().slice(0, 36)}"`;
    let rects = [];
    if (media) rects = [el.getBoundingClientRect()];
    else
      for (const t of texts) {
        const rg = document.createRange();
        rg.selectNodeContents(t);
        rects.push(...rg.getClientRects());
      }
    rects = rects.filter((r) => r.width >= 2 && r.height >= 2 && (!onlyInView || (r.bottom > 0 && r.top < vh)));
    if (!rects.length) continue;

    // 1. Past the card's edge.
    //    A box between the content and the card that clips or scrolls (a code
    //    block, a folding panel) owns that content; rule 2 and the clip check
    //    speak for it.
    let card = el.parentElement;
    while (card && card !== document.body && !isCard(card)) {
      const cs = getComputedStyle(card);
      if (cs.overflowX !== "visible" || cs.overflowY !== "visible") {
        card = null;
        break;
      }
      card = card.parentElement;
    }
    if (card && card !== document.body) {
      const b = card.getBoundingClientRect();
      if (rects.some((r) => r.left < b.left - 2 || r.right > b.right + 2 || r.top < b.top - 2 || r.bottom > b.bottom + 2))
        push(`${label} runs past the edge of its card ${name(card)}`);
    }

    // 2. Clipped by a box that scrolls. A box that scrolls on one axis clips
    //    the other, and a card that scrolls sideways hides what is past its
    //    edge. Page-height scrollers (a sheet, a menu) are left alone.
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const cs = getComputedStyle(a);
      const sx = cs.overflowX === "auto" || cs.overflowX === "scroll";
      const sy = cs.overflowY === "auto" || cs.overflowY === "scroll";
      if (!sx && !sy) continue;
      const b = a.getBoundingClientRect();
      if (b.height > vh * 0.9) break;
      // A list that scrolls is not clipped; a box that overflows by a few
      // pixels because it was only meant to scroll sideways is.
      const vert = a.scrollHeight - a.clientHeight <= 32 && rects.some((r) => r.top < b.top - 1 || r.bottom > b.bottom + 1);
      const side = (isCard(a) || a.scrollWidth - a.clientWidth < 48) && rects.some((r) => r.left < b.left - 1 || r.right > b.right + 1);
      if (vert || side) push(`${label} is clipped by ${name(a)}, which scrolls`);
      break;
    }
  }
  return out;
}

module.exports = { cardEdges };
