import { z } from 'zod';

export const strongPasswordSchema = z
	.string()
	.min(12, 'Password must be at least 12 characters long')
	.refine((value) => /[A-Z]/.test(value), 'Password must include at least one uppercase letter')
	.refine((value) => /[a-z]/.test(value), 'Password must include at least one lowercase letter')
	.refine((value) => /[0-9]/.test(value), 'Password must include at least one number')
	.refine((value) => /[^A-Za-z0-9]/.test(value), 'Password must include at least one special character');
