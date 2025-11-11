import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { authOptions, type SessionUser } from '@/server/auth';
import { prisma } from '@/server/db';
import { userHasOrganizationAccess } from '@/server/orgAccess';
import { getOrgViewerPermissions } from '@/server/orgPermissions';
import OrgSidebarNav, { type OrgSidebarItem } from './org-sidebar-nav';

export default async function OrganizationLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const organization = await prisma.organization.findUnique({
    where: { slug },
    select: { id: true, name: true, visibility: true },
  });
  if (!organization) {
    return notFound();
  }

  const session = await getServerSession(authOptions);
  const sessionUser = session?.user as SessionUser | undefined;
  const viewerId = sessionUser?.id ?? null;

  const hasAccess = await userHasOrganizationAccess(organization.id, organization.visibility, viewerId);
  if (!hasAccess) {
    return notFound();
  }

  const permissions = await getOrgViewerPermissions(organization.id, viewerId);

  const navItems: OrgSidebarItem[] = [
    { label: 'Overview', href: `/orgs/${slug}`, segment: null },
    { label: 'Team', href: `/orgs/${slug}/team`, segment: 'team' },
    { label: 'Inventory', href: `/orgs/${slug}/inventory`, segment: 'inventory' },
    { label: 'Projects', href: `/orgs/${slug}/projects`, segment: 'projects' },
  ];

  if (permissions.canViewRequests) {
    navItems.push({ label: 'Requests', href: `/orgs/${slug}/requests`, segment: 'requests' });
  }

  if (permissions.canViewReports) {
    navItems.push({ label: 'Reports', href: `/orgs/${slug}/reports`, segment: 'reports' });
  }

  return (
    <div className="flex min-h-[calc(100vh-64px)] bg-gray-50">
      <aside className="hidden w-64 border-r border-gray-200 bg-white md:block">
        <OrgSidebarNav items={navItems} organizationName={organization.name} />
      </aside>
      <main className="flex-1 px-4 py-6 md:px-8 md:py-10">
        <div className="mx-auto w-full max-w-5xl">
          {children}
        </div>
      </main>
    </div>
  );
}
