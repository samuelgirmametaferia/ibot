import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { resetPasswordWithToken } from '@/server/authFlow';
import { strongPasswordSchema } from '@/server/validation';

const bodySchema = z.object({
  token: z.string().min(1),
  password: strongPasswordSchema,
});

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const data = bodySchema.parse(json);
    const ok = await resetPasswordWithToken(data.token, data.password);
    if (!ok) {
      return NextResponse.json({ error: 'Invalid or expired token' }, { status: 400 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error(error);
    let message = 'Unable to reset password';
    if (error instanceof z.ZodError) {
      message = error.issues[0]?.message ?? 'Invalid data';
    } else if (error instanceof Error && error.message) {
      message = error.message;
    }
    return NextResponse.json({ error: message }, { status: 400 });
  }
}