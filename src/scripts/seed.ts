import { PrismaClient, OrganizationVisibility } from '@prisma/client';
import bcrypt from 'bcrypt';

const prisma = new PrismaClient();

type RoleName = 'GLOBAL_ADMIN' | 'ORGANIZATION_ADMIN' | 'MANAGER' | 'HOLDER' | 'MEMBER' | 'VIEWER';

async function main() {
  // Users
  const [adminEmail, orgAdminEmail, managerEmail, holderEmail, memberEmail, viewerEmail] = [
    'samuelg2027@hmacademy.org',
    'org.admin@example.com',
    'manager@example.com',
    'holder@example.com',
    'member@example.com',
    'viewer@example.com',
  ];

  const password = await bcrypt.hash('Str0ngPass!123', 10);
  const verifiedAt = new Date();

  const [globalAdmin, orgAdmin, manager, holder, member, viewer] = await Promise.all([
  prisma.user.upsert({ where: { email: adminEmail }, create: { email: adminEmail, hashedPassword: password, name: 'Samuel G', emailVerified: verifiedAt, status: 'Keeping the lights on.' }, update: { emailVerified: verifiedAt, name: 'Samuel G', status: 'Keeping the lights on.' } }),
    prisma.user.upsert({ where: { email: orgAdminEmail }, create: { email: orgAdminEmail, hashedPassword: password, name: 'Org Admin', emailVerified: verifiedAt }, update: { emailVerified: verifiedAt } }),
    prisma.user.upsert({ where: { email: managerEmail }, create: { email: managerEmail, hashedPassword: password, name: 'Manager', emailVerified: verifiedAt }, update: { emailVerified: verifiedAt } }),
    prisma.user.upsert({ where: { email: holderEmail }, create: { email: holderEmail, hashedPassword: password, name: 'Holder', emailVerified: verifiedAt }, update: { emailVerified: verifiedAt } }),
    prisma.user.upsert({ where: { email: memberEmail }, create: { email: memberEmail, hashedPassword: password, name: 'Member', emailVerified: verifiedAt }, update: { emailVerified: verifiedAt } }),
    prisma.user.upsert({ where: { email: viewerEmail }, create: { email: viewerEmail, hashedPassword: password, name: 'Viewer', emailVerified: verifiedAt }, update: { emailVerified: verifiedAt } }),
  ]);

  // Organization
  const org = await prisma.organization.upsert({
    where: { slug: 'demo' },
    create: { name: 'Demo Org', slug: 'demo', visibility: OrganizationVisibility.PUBLIC },
    update: { visibility: OrganizationVisibility.PUBLIC },
  });

  const privateOrg = await prisma.organization.upsert({
    where: { slug: 'private-lab' },
    create: { name: 'Private Lab', slug: 'private-lab', visibility: OrganizationVisibility.PRIVATE },
    update: { visibility: OrganizationVisibility.PRIVATE },
  });

  // Global role
  const globalRole: RoleName = 'GLOBAL_ADMIN';
  const existingGlobal = await prisma.globalRoleAssignment.findFirst({ where: { userId: globalAdmin.id, role: globalRole } });
  if (!existingGlobal) {
    await prisma.globalRoleAssignment.create({ data: { userId: globalAdmin.id, role: globalRole } });
  }

  // Org memberships
  const roles: Array<[string, RoleName]> = [
    [orgAdmin.id, 'ORGANIZATION_ADMIN'],
    [manager.id, 'MANAGER'],
    [holder.id, 'HOLDER'],
    [member.id, 'MEMBER'],
    [viewer.id, 'VIEWER'],
  ];
  for (const [userId, role] of roles) {
    const exists = await prisma.organizationMembership.findFirst({ where: { userId, organizationId: org.id, role } });
    if (!exists) await prisma.organizationMembership.create({ data: { userId, organizationId: org.id, role } });
  }

  // Private org memberships (limited to org admin and manager)
  const privateRoles: Array<[string, RoleName]> = [
    [orgAdmin.id, 'ORGANIZATION_ADMIN'],
    [manager.id, 'MANAGER'],
  ];
  for (const [userId, role] of privateRoles) {
    const exists = await prisma.organizationMembership.findFirst({ where: { userId, organizationId: privateOrg.id, role } });
    if (!exists) await prisma.organizationMembership.create({ data: { userId, organizationId: privateOrg.id, role } });
  }

  // Inventory items
  const [raspPi, servo, wire] = await Promise.all([
    prisma.resourceItem.upsert({
      where: { id: 'raspi' },
      update: {},
      create: {
        id: 'raspi',
        organizationId: org.id,
        name: 'Raspberry Pi 4',
        physicalQuantity: 5,
        inUseQuantity: 2,
        lostQuantity: 0,
        quantity: 3,
        unit: 'pcs',
        location: 'Shelf A',
      },
    }),
    prisma.resourceItem.upsert({
      where: { id: 'servo' },
      update: {},
      create: {
        id: 'servo',
        organizationId: org.id,
        name: 'Servo Motor',
        physicalQuantity: 25,
        inUseQuantity: 4,
        lostQuantity: 1,
        quantity: 20,
        unit: 'pcs',
        location: 'Bin C',
      },
    }),
    prisma.resourceItem.upsert({
      where: { id: 'wire' },
      update: {},
      create: {
        id: 'wire',
        organizationId: org.id,
        name: 'Hook-up Wire',
        physicalQuantity: 120,
        inUseQuantity: 10,
        lostQuantity: 0,
        quantity: 110,
        unit: 'm',
        location: 'Spool D',
      },
    }),
  ]);

  // Project
  const project = await prisma.project.upsert({
    where: { id: 'demo-project' },
    update: {},
    create: { id: 'demo-project', organizationId: org.id, name: 'Line Follower Robot', description: 'Build a robot that follows a line', createdById: manager.id },
  });

  await Promise.all([
    prisma.projectResource.upsert({ where: { id: 'pr-1' }, update: {}, create: { id: 'pr-1', projectId: project.id, itemId: raspPi.id, name: 'Raspberry Pi 4', quantity: 1, unit: 'pcs' } }),
    prisma.projectResource.upsert({ where: { id: 'pr-2' }, update: {}, create: { id: 'pr-2', projectId: project.id, itemId: servo.id, name: 'Servo Motor', quantity: 4, unit: 'pcs' } }),
    prisma.projectResource.upsert({ where: { id: 'pr-3' }, update: {}, create: { id: 'pr-3', projectId: project.id, name: 'Battery Pack', quantity: 2, unit: 'pcs' } }),
    prisma.projectResource.upsert({ where: { id: 'pr-4' }, update: {}, create: { id: 'pr-4', projectId: project.id, itemId: wire.id, name: 'Hook-up Wire', quantity: 20, unit: 'm' } }),
  ]);

  console.log('Seed complete. Demo users:');
  console.log('Global Admin:', adminEmail);
  console.log('Org Admin:', orgAdminEmail);
  console.log('Manager:', managerEmail);
  console.log('Holder:', holderEmail);
  console.log('Member:', memberEmail);
  console.log('Viewer:', viewerEmail);
  console.log('Password: Str0ngPass!123');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
}).finally(async () => {
  await prisma.$disconnect();
});
