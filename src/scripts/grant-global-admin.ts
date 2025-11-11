import bcrypt from 'bcrypt';
import { PrismaClient, Role } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const [, , emailArg, passwordArg] = process.argv;
  if (!emailArg) {
    console.error('Usage: npm run grant:global-admin -- <email> [newPassword]');
    process.exit(1);
  }

  const email = emailArg.toLowerCase().trim();
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user) {
    console.error(`No user found for ${email}`);
    process.exit(1);
  }

  const existingAdmin = await prisma.globalRoleAssignment.findFirst({ where: { userId: user.id, role: Role.GLOBAL_ADMIN } });
  if (!existingAdmin) {
    await prisma.globalRoleAssignment.create({ data: { userId: user.id, role: Role.GLOBAL_ADMIN } });
    console.log(`Granted global admin role to ${email}.`);
  } else {
    console.log(`${email} is already a global admin.`);
  }

  if (!user.emailVerified) {
    await prisma.user.update({ where: { id: user.id }, data: { emailVerified: new Date() } });
    console.log('Email verification timestamp refreshed.');
  }

  if (passwordArg) {
    const hashedPassword = await bcrypt.hash(passwordArg, 10);
    await prisma.user.update({ where: { id: user.id }, data: { hashedPassword } });
    console.log('Password updated.');
  }

  console.log('Done.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
