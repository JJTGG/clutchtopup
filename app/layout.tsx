import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ClutchTopUp",
  description: "Explore digital services and manage your top-up orders.",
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