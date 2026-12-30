import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: {
    default: "CompX — AI Tennis Analysis",
    template: "%s · CompX",
  },
  description:
    "Upload a clip of your tennis strokes and get an instant, specific breakdown of what you do well and what to fix — free, no sign-up required.",
  applicationName: "CompX",
  // Full-screen, app-like launch when added to an iPhone home screen.
  appleWebApp: { capable: true, title: "CompX", statusBarStyle: "black" },
};

export const viewport: Viewport = {
  themeColor: "#080f0b",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>{children}</body>
    </html>
  );
}
