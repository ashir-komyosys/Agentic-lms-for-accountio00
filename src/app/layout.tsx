import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Source_Serif_4 } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { QueryProvider } from "@/components/providers/QueryProvider";
import { FloatingAgentPanel } from "@/components/agents/FloatingAgentPanel";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

const sourceSerif = Source_Serif_4({
  subsets: ["latin"],
  variable: "--font-serif-editorial",
  display: "swap",
  weight: ["400", "600"],
});

export const metadata: Metadata = {
  title: "Accountio Agentic LMS | Learn AI. Build with it.",
  description:
    "Accountio Agentic LMS — Multi-institution AI-powered learning, academic operations, and applied research platform by Accountio AI.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F8F9FB" },
    { media: "(prefers-color-scheme: dark)", color: "#111113" },
  ],
};

const themeInitScript = `(function(){try{var t=localStorage.getItem('accountio-lms-theme');var d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',!!d);}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${jetbrainsMono.variable} ${sourceSerif.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-dvh bg-[var(--background)] font-sans text-[var(--text-primary)] antialiased selection:bg-[var(--primary-subtle)] selection:text-[var(--primary-accessible)]">
        <ThemeProvider>
          <QueryProvider>
            {children}
            <FloatingAgentPanel />
          </QueryProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
