import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import bcrypt from 'bcrypt';
import { prisma } from '@/server/db';
import { strongPasswordSchema } from '@/server/validation';
import { issueEmailVerificationToken } from '@/server/authFlow';

const bodySchema = z.object({
  name: z.string().trim().max(100).optional(),
  email: z.string().trim().toLowerCase().email(),
  password: strongPasswordSchema,
});

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const data = bodySchema.parse(json);

    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) {
      return NextResponse.json({ error: 'Email already registered' }, { status: 400 });
    }

    const hashedPassword = await bcrypt.hash(data.password, 10);
    await prisma.user.create({
      data: {
        email: data.email,
        name: data.name,
        hashedPassword,
      },
    });

    await issueEmailVerificationToken(data.email);

    return NextResponse.json({ success: true, requiresVerification: true }, { status: 201 });
  } catch (error) {
    console.error(error);
    let message = 'Unable to sign up';
    if (error instanceof z.ZodError) {
      message = error.issues[0]?.message ?? 'Invalid data';
    } else if (error instanceof Error && error.message) {
      message = error.message;
    }
    return NextResponse.json({ error: message }, { status: 400 });
  }
}