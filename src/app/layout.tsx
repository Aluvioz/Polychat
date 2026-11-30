import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Polychat | Comunicação interna",
  description: "Plataforma de comunicação interna do Polychat para a FORD."
};

export const viewport: Viewport = {
  themeColor: "#00095B",
  width: "device-width",
  initialScale: 1
};

export default function RootLayout({
  children
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body><a className="skip-link" href="#main-content">Pular para o conteúdo principal</a><div id="main-content" tabIndex={-1}>{children}</div></body>
    </html>
  );
}
