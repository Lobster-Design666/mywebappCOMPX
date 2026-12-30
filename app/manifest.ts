import type { MetadataRoute } from "next";

/** Makes CompX installable to a phone's home screen as a full-screen app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "CompX — AI Tennis Lab",
    short_name: "CompX",
    description: "Film your strokes and get a specific technique breakdown, phase by phase.",
    // Opening the installed app skips the marketing page.
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#080f0b",
    theme_color: "#080f0b",
    categories: ["sports", "health", "fitness"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
