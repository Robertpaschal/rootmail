import type { MetadataRoute } from "next";

/** Only the doors are public: sign in and sign up. Everything behind them is someone's workspace. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: ["/login", "/signup"], disallow: "/" }],
  };
}
