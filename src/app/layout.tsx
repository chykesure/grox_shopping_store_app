import type { Metadata } from "next";
// font-sans is set in tailwind.config;
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/lib/theme-provider";

;



export const metadata: Metadata = {
  title: "Grox Supermarket â€” POS & ERP",
  description: "Modern POS and ERP system for supermarket retail. Sales, inventory, customers, suppliers, and reporting â€” all in one place.",
  keywords: ["POS", "ERP", "supermarket", "retail", "inventory", "Grox"],
  authors: [{ name: "Grox Shopping Store" }],
  icons: {
    icon: "/logo.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`  font-sans antialiased bg-background text-foreground min-h-screen`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem={false}
          disableTransitionOnChange
        >
          {children}
          <Toaster position="top-right" richColors closeButton />
        </ThemeProvider>
      </body>
    </html>
  );
}
