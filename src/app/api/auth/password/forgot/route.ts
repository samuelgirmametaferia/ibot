import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { issuePasswordResetToken } from '@/server/authFlow';

const bodySchema = z.object({ email: z.string().trim().toLowerCase().email() });

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const data = bodySchema.parse(json);
    await issuePasswordResetToken(data.email);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Unable to process request' }, { status: 400 });
  }
}