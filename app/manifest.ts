import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Entrenamiento",
    short_name: "Entrenamiento",
    description: "Tu plan de entrenamiento, adaptado a tu turno.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#f7f4ec",
    theme_color: "#f7f4ec",
    orientation: "portrait",
    icons: [
      {
        src: "/icons/icon-v2-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-v2-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/icons/icon-maskable-v2-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
