import type { Metadata, Viewport } from "next";
import { Inter, Fraunces } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", weight: ["400", "500"] });

export const metadata: Metadata = {
  title: { default: "Scan & Simplify", template: "%s · Scan & Simplify" },
  description: "Digital medical records and simple patient summaries for PHC nurses.",
};

export const viewport: Viewport = { themeColor: "#123C3A", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${fraunces.variable}`}>
      <body>{children}</body>
    </html>
  );
}
