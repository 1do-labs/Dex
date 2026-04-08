import type { Metadata } from 'next';
import '@rainbow-me/rainbowkit/styles.css';
import './globals.css';
import Providers from './providers';
import Header from '@/components/Header';
import Footer from '@/components/Footer';

export const metadata: Metadata = {
  title: 'PeerDex',
  description: 'PeerDex intent-based exchange: off-chain signed intents, on-chain full-fill settlement through your own 7702-activated wallet.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh">
      <body>
        <Providers>
          <div className="min-h-screen bg-peer-bg text-white font-sans selection:bg-peer-pink selection:text-white overflow-x-hidden flex flex-col">
            {/* Dynamic Background Elements */}
            <div className="fixed inset-0 pointer-events-none overflow-hidden opacity-20 z-0">
              <div className="absolute top-20 left-10 w-20 h-20 bg-peer-pink rounded-xl rotate-12 animate-pulse"></div>
              <div className="absolute bottom-40 right-20 w-32 h-32 bg-peer-cyan rounded-3xl -rotate-12 animate-bounce"></div>
              <div className="absolute top-1/2 left-1/4 w-12 h-12 bg-peer-lime rounded-lg rotate-45"></div>
            </div>

            <Header />
            
            <main className="flex-grow relative z-10">
              {children}
            </main>

            <Footer />
          </div>
        </Providers>
      </body>
    </html>
  );
}
