import type { Metadata } from "next";
import { Inter, Playfair_Display } from "next/font/google";
import "./globals.css";
import { Sidebar } from "@/components/Sidebar";
import { AuthGate } from "@/components/AuthGate";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });
const playfair = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-serif",
});

export const metadata: Metadata = {
  title: "Lume Analyst · Lume",
  description:
    "Assistente analítico de estoque, vendas, giro e lojas — projeto de demonstração com dados sintéticos.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" className={`${inter.variable} ${playfair.variable}`}>
      <body className="font-sans">
        <AuthGate>
          <Sidebar />
          <main className="min-h-screen px-4 pb-8 pt-20 md:ml-64 md:px-8 md:pt-8">
            {children}
          </main>
        </AuthGate>
      </body>
    </html>
  );
}
