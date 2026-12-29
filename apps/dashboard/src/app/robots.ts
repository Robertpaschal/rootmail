import type { MetadataRoute } from "next";

/** Only the doors are public: sign in and sign up. Everything behind them is
 *  someone's workspace. The site's own scripts and styles stay readable, so a
 *  crawler sees those two pages as a person does. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/login", "/signup", "/_next/static/"], disallow: "/" }],
  };
}
