import type { Metadata } from 'next';
import '@fontsource/fraunces/400.css';
import '@fontsource/fraunces/600.css';
import '@fontsource/fraunces/400-italic.css';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './globals.css';
import BetaBar from '@/components/Beta';

export const metadata: Metadata = {
  title: 'Pastworthy — Every leaf has a story',
  description:
    'Start with one name. We search the historical records, find your family and write the stories of their lives — with photos, maps and a film to share.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col">
        <BetaBar />
        {children}
      </body>
    </html>
  );
}
