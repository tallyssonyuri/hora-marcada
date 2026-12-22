import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Hora Marcada", short_name: "Hora Marcada", start_url: "/", display: "standalone",
    background_color: "#fbf7f4", theme_color: "#5c2e3e",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
