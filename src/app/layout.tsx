import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "VETYCOS CLOUD", template: "%s · VETYCOS CLOUD" },
  description: "Veterinary clinic management for Vetycos, Jammu",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0f2445" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body>{children}</body>
    </html>
  );
}
