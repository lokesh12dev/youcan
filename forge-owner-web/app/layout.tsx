import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, Space_Grotesk } from 'next/font/google';
import { OwnerProvider } from '@/components/owner-provider';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-jakarta',
  display: 'swap',
});

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-space',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'FORGE FITNESS — Owner Business OS',
  description: 'Multi-branch gym management, accounting, CRM, and operations console.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" data-theme="dark" className={`${plusJakarta.variable} ${spaceGrotesk.variable}`}>
      <body className={plusJakarta.className}>
        <OwnerProvider>{children}</OwnerProvider>
      </body>
    </html>
  );
}
