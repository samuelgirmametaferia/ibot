import { prisma } from '@/server/db';
import { getUserRank, getUserRanks } from '@/lib/rbac';

async function main() {
  const email = process.argv[2];

  if (!email) {
    console.error('Usage: node --import tsx src/scripts/show-user-rank.ts <email>');
    process.exit(1);
  }

  const user = await prisma.user.findUnique({ where: { email } });

  if (!user) {
    console.error(`No user found for ${email}`);
    process.exit(1);
  }

  const ranks = await getUserRanks(user.id);
  const topRank = await getUserRank(user.id);

  console.log(JSON.stringify({
    id: user.id,
    email: user.email,
    ranks,
    topRank,
  }, null, 2));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });