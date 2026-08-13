import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "jins · Instant Board",
  description: "jis's 메모를 자유롭게 붙여 두는 개인용 메모 보드",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko" className="h-full">
      <body className="min-h-full antialiased">{children}</body>
    </html>
  );
}
