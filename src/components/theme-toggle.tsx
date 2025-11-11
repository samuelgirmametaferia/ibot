"use client";

import { useEffect, useState } from 'react';
import { useTheme } from './theme-provider';

export default function ThemeToggle() {
  const { theme, toggleTheme, ready } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const label = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';
  const text = theme === 'dark' ? 'Light mode' : 'Dark mode';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      disabled={!ready}
      aria-label={label}
      className="rounded border border-gray-300 dark:border-gray-600 px-3 py-1 text-xs font-medium text-gray-700 dark:text-gray-200 hover:bg-gray-900 hover:text-white transition disabled:opacity-60"
    >
      {mounted ? text : 'Theme'}
    </button>
  );
}
