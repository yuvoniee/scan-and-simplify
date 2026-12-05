import type { Metadata, Viewport } from "next";
import "./globals.css";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import { UiTranslator } from "@/components/ui-translator";


export const metadata: Metadata = {
  title: { default: "Scan & Simplify", template: "%s · Scan & Simplify" },
  description: "Digital medical records and simple patient summaries for PHC nurses.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#123C3A" },
    { media: "(prefers-color-scheme: dark)", color: "#0F1514" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body>
        {children}
        <UiTranslator />
      </body>
    </html>
  );
}
