import type { Metadata } from "next";
import "./globals.css";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { VisitTracker } from "@/components/VisitTracker";
import { AuthProvider } from "@/lib/session";
import { geistSans } from "@/lib/fonts";
import { SITE_URL } from "@/lib/site";

const TITLE = "ProsVault — Hire trusted local pros | by 3PandaLabs";
const DESCRIPTION =
  "Post what you need done — plumbing, cleaning, a CA, a web developer — and get quotes from local pros in India and the US. Free for customers and pros. You pay the pro directly.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: TITLE, template: "%s — ProsVault" },
  description: DESCRIPTION,
  applicationName: "ProsVault",
  openGraph: {
    type: "website",
    siteName: "ProsVault by 3PandaLabs",
    url: SITE_URL,
    title: TITLE,
    description: DESCRIPTION,
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`flex min-h-screen flex-col antialiased ${geistSans.variable}`}>
        <AuthProvider>
          <VisitTracker />
          <Header />
          <div className="flex-1">{children}</div>
          <Footer />
        </AuthProvider>
      </body>
    </html>
  );
}
