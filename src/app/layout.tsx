import type { Metadata, Viewport } from 'next';
import './globals.css';
import './design-system.css';
import './control-center.css';
import { DesignAppearance } from '@/components/design/DesignSelector';
import { DevAreaAnnotator } from '@/components/dev/DevAreaAnnotator';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0c1c28',
};

export const metadata: Metadata = {
  title: 'Navegando MKT • Sistema Operacional',
  description: 'Quem grava, onde e para qual cliente, em cada dia.',
  applicationName: 'Navegando MKT',
  appleWebApp: {
    capable: true,
    title: 'Navegando MKT',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: [
      { url: '/favicon.ico' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR" data-design="control" suppressHydrationWarning>
      <body className="min-h-screen bg-[var(--ui-page)] text-[var(--ui-text)] font-sans antialiased selection:bg-[var(--ui-accent)]/30 selection:text-foreground">
        <DesignAppearance />
        {children}
        {process.env.NODE_ENV === 'development' && <DevAreaAnnotator />}
      </body>
    </html>
  );
}
