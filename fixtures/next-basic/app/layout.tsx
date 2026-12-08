import type { ReactNode } from 'react';

export const metadata = { title: 'Tapframe next-basic' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, sans-serif', margin: 16 }}>{children}</body>
    </html>
  );
}
