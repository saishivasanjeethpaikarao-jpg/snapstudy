import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Hackcember '26 — Gemma 4 Study Reel",
  description: "Photo of a page in, five short teaching cards and a quiz out.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
