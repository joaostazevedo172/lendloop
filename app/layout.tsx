import { ClerkProvider } from "@clerk/nextjs";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";
import { ConvexClientProvider } from "@/components/convex-client-provider";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "LendLoop — borrow what you need", template: "%s · LendLoop" },
  description: "Borrow what you need. Lend what you don't. A tool library for your street.",
};

export const viewport: Viewport = { themeColor: "#f8f7f3" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="min-h-dvh">
        <ClerkProvider>
          <ConvexClientProvider>
            <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-surface focus:px-3 focus:py-2">
              Skip to content
            </a>
            <SiteHeader />
            <main id="main" className="mx-auto w-full max-w-5xl px-4 pb-24 pt-8 sm:px-6">
              {children}
            </main>
            <Toaster position="bottom-center" toastOptions={{ className: "font-sans" }} />
          </ConvexClientProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}
