import { NextResponse } from 'next/server';

export async function POST() {
	return NextResponse.json(
		{ error: 'This endpoint has moved to /api/auth/verify-email/resend. Use that route instead.' },
		{ status: 410 },
	);
}

export const dynamic = 'force-dynamic';
