import type { Metadata, Viewport } from "next";
import "./fonts.css";
import "./globals.css";
import { ThemeProvider } from "@/components/providers/ThemeProvider";

export const metadata: Metadata = {
  title: "Accountio Agentic LMS | Learn AI. Build with it.",
  description:
    "Accountio Agentic LMS — Multi-institution AI-powered learning, academic operations, and applied research platform by Accountio AI.",
  icons: {
    icon: [
      {
        url: "/images/accountio-logo-dark-dots.png",
        media: "(prefers-color-scheme: light)",
      },
      {
        url: "/images/accountio-logo-white-dots.webp",
        media: "(prefers-color-scheme: dark)",
      },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F8F9FB" },
    { media: "(prefers-color-scheme: dark)", color: "#111113" },
  ],
};

const themeInitScript = `(function(){try{var t=localStorage.getItem('accountio-lms-theme');var d=t==='dark';document.documentElement.classList.toggle('dark',!!d);}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
    >
      <head>
        <link rel="preload" href="/fonts/inter-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/jetbrains-mono-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/source-serif-4-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-dvh bg-[var(--background)] font-sans text-[var(--text-primary)] antialiased selection:bg-[var(--primary-subtle)] selection:text-[var(--primary-accessible)]">
        <ThemeProvider>
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
