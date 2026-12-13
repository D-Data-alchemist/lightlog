import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "../components/styles.css";

export const metadata: Metadata = {
  title: "LightLog",
  description: "Keep a record of how many hours of electricity you got.",
};
export const viewport: Viewport = { themeColor: "#050507" };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
