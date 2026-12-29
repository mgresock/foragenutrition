import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Forage",
    short_name: "Forage",
    description: "Track nutrition, plan meals and shop within your budget.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#faf8f2",
    theme_color: "#faf8f2",
    orientation: "portrait",
    icons: [
      { src: "/api/icon/192", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/api/icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
    ],
    categories: ["health", "food", "fitness"],
  };
}
