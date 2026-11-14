import type { Metadata } from "next";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/lib/theme-provider";
import { DevDashboard } from '@/components/dev-dashboard'

export const metadata: Metadata = {
  title: "Grox Supermarket  POS & ERP",
  description: "Modern POS and ERP system for supermarket retail. Sales, inventory, customers, suppliers, and reporting — all in one place.",
  keywords: ["POS", "ERP", "supermarket", "retail", "inventory", "Grox"],
  authors: [{ name: "Grox Shopping Store" }],
  icons: {
    icon: "/grox-logo.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="icon" type="image/svg+xml" href="/grox-logo.svg" />
      </head>
      <body
        className="font-sans antialiased bg-background text-foreground min-h-screen"
      >
        <ThemeProvider>
          {children}
          <Toaster position="top-right" richColors closeButton />
          <DevDashboard />
        </ThemeProvider>
      </body>
    </html>
  );
}