import type { Metadata } from 'next';
import { OwnerProvider } from '@/components/owner-provider';
import './globals.css';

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
    <html lang="en" data-theme="light">
      <body>
        <OwnerProvider>{children}</OwnerProvider>
      </body>
    </html>
  );
}
