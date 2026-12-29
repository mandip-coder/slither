import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Coil Rush · Multiplayer Snake",
    short_name: "Coil Rush",
    description:
      "Steer, boost and outgrow rivals in a live multiplayer snake arena.",
    start_url: "/",
    display: "standalone",
    orientation: "landscape",
    background_color: "#0b1128",
    theme_color: "#0b1128",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
