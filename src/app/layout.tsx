import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '../index.css';

export const metadata: Metadata = {
  title: 'AI Motion Content Factory — Local SQLite Studio',
  description:
    'Self-hosted AI video script and storyboard studio powered by Gemini and a local SQLite database for direct local Linux video rendering.',
  openGraph: {
    title: 'AI Motion Content Factory — Local SQLite Studio',
    description:
      'Generate, preview, edit, and save YouTube Shorts scripts and storyboards directly into a local SQLite production queue.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@500;600;700&family=DM+Sans:ital,opsz,wght@0,9..40,400;0,9..40,500;0,9..40,600;0,9..40,700;1,9..40,400&family=JetBrains+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="antialiased selection:bg-[#1D4ED8]/15 selection:text-[#1D4ED8] dark:selection:bg-[#60A5FA]/25 dark:selection:text-[#F8FAFC]">
        {children}
      </body>
    </html>
  );
}
