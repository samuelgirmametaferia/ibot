import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyEmailWithToken } from '@/server/authFlow';

const bodySchema = z.object({ token: z.string().min(1) });

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const { token } = bodySchema.parse(json);
    const result = await verifyEmailWithToken(token);
    if (!result.success) {
      return NextResponse.json({ error: 'Invalid or expired verification link.' }, { status: 400 });
    }
    return NextResponse.json({ success: true, alreadyVerified: Boolean(result.alreadyVerified) });
  } catch (error) {
    console.error(error);
    const message = error instanceof z.ZodError ? error.issues[0]?.message ?? 'Invalid data' : 'Unable to verify email';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
