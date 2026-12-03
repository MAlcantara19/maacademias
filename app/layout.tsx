import type { Metadata, Viewport } from "next";
import "./globals.css";
import { RegistrarSW } from "@/components/RegistrarSW";
import { RegistroErros } from "@/components/RegistroErros";
import { SCRIPT_ACESSIBILIDADE } from "@/lib/acessibilidade";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://maacademias.vercel.app"),
  title: "MA Academias",
  // código do Google Search Console (prova que o site é seu): variável NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION na Vercel
  verification: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } : undefined,
  description: "Horários, chamada, ranking e campeonatos da sua academia de lutas.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon-192.png", apple: "/icon-192.png" },
  appleWebApp: { capable: true, title: "MA Academias", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#121a36",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        {/* letra maior / contraste alto escolhidos no aparelho, antes de desenhar a tela */}
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_ACESSIBILIDADE }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700;800&family=Barlow:wght@400;500;600&family=Bebas+Neue&family=Merriweather:wght@900&family=Nunito:wght@900&family=Russo+One&display=swap"
        />
      </head>
      <body className="min-h-dvh antialiased">
        <RegistrarSW />
        <RegistroErros />
        {children}
      </body>
    </html>
  );
}
