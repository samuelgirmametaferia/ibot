import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { issueEmailVerificationToken } from '@/server/authFlow';

const bodySchema = z.object({ email: z.string().trim().toLowerCase().email() });

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const { email } = bodySchema.parse(json);
    const result = await issueEmailVerificationToken(email);
    const alreadyVerified = result.status === 'already-verified';
    return NextResponse.json({ success: true, alreadyVerified });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Unable to send verification email' }, { status: 400 });
  }
}
