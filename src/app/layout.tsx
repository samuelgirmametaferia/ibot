import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import Providers from './providers';
import HeaderNav from '@/components/header-nav';

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: 'I-Bot',
  description: 'Project and inventory organizer with RBAC and email requests',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="bg-white text-gray-900 dark:bg-gray-950 dark:text-gray-100">
      <body className={inter.className + ' min-h-screen bg-white text-gray-900 transition-colors dark:bg-gray-950 dark:text-gray-100'}>
        <Providers>
          <div className="min-h-screen flex flex-col">
            <header className="border-b border-gray-200 bg-white/90 p-4 shadow-sm backdrop-blur dark:border-gray-800 dark:bg-gray-900/60">
              <div className="flex items-center justify-between gap-4">
                <h1 className="text-lg font-semibold text-gray-900 dark:text-gray-100">I-Bot</h1>
                <HeaderNav />
              </div>
            </header>
            <main className="flex-1 p-4 w-full">
              {children}
            </main>
            <footer className="border-t border-gray-200 bg-gray-50 p-4 text-center text-xs text-gray-600 dark:border-gray-800 dark:bg-gray-900/60 dark:text-gray-400">© {new Date().getFullYear()} I-Bot</footer>
          </div>
        </Providers>
      </body>
    </html>
  );
}
