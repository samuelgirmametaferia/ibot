import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { issueLoginCode } from '@/server/authFlow';

const bodySchema = z.object({ email: z.string().trim().toLowerCase().email() });

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const data = bodySchema.parse(json);
    const result = await issueLoginCode(data.email);
    if (result.status === 'verify-required') {
      return NextResponse.json({ error: 'Email not verified. Check your inbox for a verification link.' }, { status: 400 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: 'Unable to send code' }, { status: 400 });
  }
}