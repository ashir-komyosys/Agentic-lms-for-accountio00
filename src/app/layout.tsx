import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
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

export const metadata: Metadata = {
  title: "Accountio Agentic LMS | Intelligent Learning. Measurable Progress. Real Impact.",
  description:
    "Production-ready, multi-organization, policy-driven Agentic Learning and Research Management System by Accountio AI.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`} suppressHydrationWarning>
      <body className="min-h-dvh antialiased">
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
