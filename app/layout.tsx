import type { Metadata } from "next";
import "@fontsource/lilita-one/latin.css";
import "@fontsource-variable/nunito";
import "./globals.css";
import "./studio.css";
export const metadata: Metadata = {
  title: "Coil Rush · Multiplayer Snake",
  description:
    "Steer, boost and outgrow rivals in a live multiplayer snake arena.",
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
