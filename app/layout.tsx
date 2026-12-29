import type { Metadata, Viewport } from "next";
import "@fontsource/lilita-one/latin.css";
import "@fontsource-variable/nunito";
import "./globals.css";
import "./studio.css";
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#0b1128",
};
export const metadata: Metadata = {
  title: "Coil Rush · Multiplayer Snake",
  description:
    "Steer, boost and outgrow rivals in a live multiplayer snake arena.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Coil Rush",
  },
  icons: {
    icon: "/icon.svg",
    apple: "/icon.svg",
  },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
