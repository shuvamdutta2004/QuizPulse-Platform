import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';

const seasonFont = localFont({
  src: [
    {
      path: '../public/font/season-font-family/SeasonSans-TRIAL-Light.ttf',
      weight: '300',
      style: 'normal',
    },
    {
      path: '../public/font/season-font-family/SeasonSans-TRIAL-Regular.ttf',
      weight: '400',
      style: 'normal',
    },
    {
      path: '../public/font/season-font-family/SeasonSans-TRIAL-Medium.ttf',
      weight: '500',
      style: 'normal',
    },
    {
      path: '../public/font/season-font-family/SeasonSans-TRIAL-SemiBold.ttf',
      weight: '600',
      style: 'normal',
    },
    {
      path: '../public/font/season-font-family/SeasonSans-TRIAL-Bold.ttf',
      weight: '700',
      style: 'normal',
    },
    {
      path: '../public/font/season-font-family/SeasonSans-TRIAL-Heavy.ttf',
      weight: '800',
      style: 'normal',
    },
  ],
  variable: '--font-season',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'QuizPulse - Realtime Live Quiz Platform',
  description: 'Interactive live multiplayer quizzes for meetings, events, and classrooms with speed scoring and real-time leaderboards.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={seasonFont.variable}>
      <body className={seasonFont.className}>
        <Navbar />
        <main>{children}</main>
        <Footer />
      </body>
    </html>
  );
}
