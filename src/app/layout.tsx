import type { Metadata, Viewport } from "next";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: "#9b1c24",
};

export const metadata: Metadata = {
  title: "BUET CSE Study Tracker — Level 1 Term 2 Knowledge Hub",
  description:
    "Structured syllabus mastery, lecture & handwritten note vault, past Term Final question bank analytics, sessional tracker, and Gemini 4 AI copilot for BUET CSE.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "CSE Tracker",
  },
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="font-sans antialiased min-h-screen">{children}</body>
    </html>
  );
}
