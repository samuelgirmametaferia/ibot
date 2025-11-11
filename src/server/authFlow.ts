import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { prisma } from './db';
import { sendEmailVerificationMail, sendLoginCodeMail, sendPasswordResetMail } from './mailer';

const CODE_TTL_MINUTES = 10;
const RESET_TTL_MINUTES = 30;
const VERIFY_TTL_HOURS = 48;

function addMinutes(date: Date, minutes: number) {
  return new Date(date.getTime() + minutes * 60 * 1000);
}

async function createEmailVerificationToken(user: { id: string; email: string }) {
  await prisma.emailVerificationToken.deleteMany({ where: { userId: user.id, used: false } });

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = await bcrypt.hash(rawToken, 10);

  await prisma.emailVerificationToken.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt: addMinutes(new Date(), VERIFY_TTL_HOURS * 60),
    },
  });

  await sendEmailVerificationMail(user.email, rawToken);
  return { token: rawToken };
}

export async function issueEmailVerificationToken(email: string) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, emailVerified: true },
  });
  if (!user) return { status: 'sent' as const };
  if (user.emailVerified) return { status: 'already-verified' as const };
  await createEmailVerificationToken(user);
  return { status: 'sent' as const };
}

export async function issueLoginCode(email: string) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, emailVerified: true },
  });
  if (!user) return { status: 'sent' as const }; // avoid user enumeration

  if (!user.emailVerified) {
    await createEmailVerificationToken(user);
    return { status: 'verify-required' as const };
  }

  await prisma.verificationCode.deleteMany({ where: { userId: user.id, used: false } });

  const rawCode = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
  const codeHash = await bcrypt.hash(rawCode, 10);

  await prisma.verificationCode.create({
    data: {
      userId: user.id,
      codeHash,
      expiresAt: addMinutes(new Date(), CODE_TTL_MINUTES),
    },
  });

  await sendLoginCodeMail(user.email, rawCode);
  return { status: 'sent' as const };
}

export async function verifyLoginCode(email: string, code: string) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || !user.emailVerified) return null;

  const now = new Date();
  const codes = await prisma.verificationCode.findMany({
    where: { userId: user.id, used: false, expiresAt: { gt: now } },
    orderBy: { createdAt: 'desc' },
  });

  for (const entry of codes) {
    const match = await bcrypt.compare(code, entry.codeHash);
    if (match) {
      await prisma.verificationCode.update({ where: { id: entry.id }, data: { used: true } });
      return user;
    }
  }

  return null;
}

export async function issuePasswordResetToken(email: string) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, emailVerified: true },
  });
  if (!user) return true; // avoid enumeration

  if (!user.emailVerified) {
    await createEmailVerificationToken(user);
    return true;
  }

  await prisma.passwordResetToken.deleteMany({ where: { userId: user.id, used: false } });

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = await bcrypt.hash(rawToken, 10);

  await prisma.passwordResetToken.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt: addMinutes(new Date(), RESET_TTL_MINUTES),
    },
  });

  await sendPasswordResetMail(user.email, rawToken);
  return true;
}

export async function resetPasswordWithToken(token: string, newPassword: string) {
  const now = new Date();
  const candidates = await prisma.passwordResetToken.findMany({
    where: { used: false, expiresAt: { gt: now } },
    orderBy: { createdAt: 'desc' },
    include: { user: true },
  });

  for (const entry of candidates) {
    const match = await bcrypt.compare(token, entry.tokenHash);
    if (!match) continue;

    if (!entry.user) return false;

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await prisma.$transaction([
      prisma.user.update({ where: { id: entry.userId }, data: { hashedPassword } }),
      prisma.passwordResetToken.update({ where: { id: entry.id }, data: { used: true } }),
    ]);
    return true;
  }

  return false;
}

export async function verifyEmailWithToken(token: string) {
  const now = new Date();
  const candidates = await prisma.emailVerificationToken.findMany({
    where: { used: false, expiresAt: { gt: now } },
    orderBy: { createdAt: 'desc' },
    include: { user: true },
  });

  for (const entry of candidates) {
    const match = await bcrypt.compare(token, entry.tokenHash);
    if (!match) continue;

    if (!entry.user) return { success: false as const };

    const alreadyVerified = Boolean(entry.user.emailVerified);
    const verifiedAt = alreadyVerified ? entry.user.emailVerified : new Date();

    await prisma.$transaction([
      prisma.user.update({ where: { id: entry.userId }, data: { emailVerified: verifiedAt ?? new Date() } }),
      prisma.emailVerificationToken.update({ where: { id: entry.id }, data: { used: true } }),
      prisma.emailVerificationToken.updateMany({ where: { userId: entry.userId, used: false }, data: { used: true } }),
    ]);

    return { success: true as const, alreadyVerified };
  }

  return { success: false as const };
}