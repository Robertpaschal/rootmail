import type { MetadataRoute } from "next";

/**
 * Lets the dashboard be added to a phone's home screen and open full screen,
 * like an app: no browser bars, its own icon, straight to Home.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "rootmail",
    short_name: "rootmail",
    description: "Send, answer and follow every email your business sends.",
    start_url: "/overview",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f7f5f0",
    theme_color: "#f7f5f0",
    icons: [
      { src: "/icon.svg", type: "image/svg+xml", sizes: "any", purpose: "any" },
      { src: "/apple-icon.png", type: "image/png", sizes: "180x180", purpose: "any" },
    ],
  };
}
