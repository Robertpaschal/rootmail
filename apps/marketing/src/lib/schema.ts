/**
 * What each page is, for search engines (schema.org JSON-LD). Only facts the
 * page itself states. The home page defines the organization; every other page
 * points at it by id, so there is one rootmail and not one per page.
 */
export const ORG = { "@id": "https://rootmail.io/#org" };
const BASE = "https://rootmail.io";

/** Home, then the pages down to this one. */
export const breadcrumbs = (...trail: { name: string; path: string }[]) => ({
  "@type": "BreadcrumbList",
  itemListElement: [{ name: "rootmail", path: "" }, ...trail].map((t, i) => ({
    "@type": "ListItem",
    position: i + 1,
    name: t.name,
    item: `${BASE}${t.path}`,
  })),
});

export const graph = (...nodes: object[]) => ({ "@context": "https://schema.org", "@graph": nodes });
