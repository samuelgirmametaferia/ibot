"use client";

import Link from 'next/link';
import { useSelectedLayoutSegment } from 'next/navigation';

export type OrgSidebarItem = {
  label: string;
  href: string;
  segment: string | null;
  badge?: string;
};

export default function OrgSidebarNav({ items, organizationName }: { items: OrgSidebarItem[]; organizationName: string }) {
  const segment = useSelectedLayoutSegment();

  return (
    <div className="flex h-full flex-col">
      <div className="px-4 py-6 border-b border-gray-200">
        <p className="text-xs uppercase tracking-wide text-gray-500">Organization</p>
        <p className="text-sm font-semibold text-gray-900 truncate" title={organizationName}>
          {organizationName}
        </p>
      </div>
      <nav className="flex-1 overflow-y-auto px-2 py-4 space-y-1 text-sm">
        {items.map((item) => {
          const isActive = (segment ?? null) === item.segment;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center justify-between rounded-md px-3 py-2 transition ${
                isActive
                  ? 'bg-black text-white shadow-sm'
                  : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900'
              }`}
            >
              <span className="font-medium">{item.label}</span>
              {item.badge && (
                <span className={`ml-3 rounded-full border px-2 text-xs ${isActive ? 'border-white text-white' : 'border-gray-300 text-gray-600'}`}>
                  {item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="px-4 py-4 border-t border-gray-200 text-xs text-gray-500">
        <Link href="/orgs" className="underline">
          Back to organizations
        </Link>
      </div>
    </div>
  );
}
