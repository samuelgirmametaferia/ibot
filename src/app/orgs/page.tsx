// Mirror enum values to avoid importing Prisma at runtime
type OrganizationVisibility = 'PUBLIC' | 'PRIVATE';
import { prisma } from '@/server/db';
import OrgsPageClient from './orgs-client';

export const dynamic = 'force-static';
export const revalidate = 300;

export default async function OrgsPage() {
  const publicOrganizations = await prisma.organization.findMany({
    where: { visibility: 'PUBLIC' },
    orderBy: { name: 'asc' },
    select: { id: true, name: true, slug: true, visibility: true },
  });

  return <OrgsPageClient initialOrganizations={publicOrganizations} />;
}