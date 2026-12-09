import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BUET CSE Study Tracker",
    short_name: "CSE Tracker",
    description:
      "Level 1 Term 2 syllabus mastery, slide & handwritten note vault, Term Final analytics, and Gemini 4 AI copilot.",
    start_url: "/",
    display: "standalone",
    background_color: "#f8f7f4",
    theme_color: "#9b1c24",
    orientation: "any",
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
