import nodemailer from 'nodemailer';

const host = process.env.SMTP_HOST || 'localhost';
const port = Number(process.env.SMTP_PORT || 1025);
const secure = String(process.env.SMTP_SECURE || 'false') === 'true';
const user = process.env.SMTP_USER || '';
const pass = process.env.SMTP_PASS || '';
const from = process.env.MAIL_FROM || 'itemizer@hmacademy.org';
const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';

const transportOptions: Record<string, unknown> = {
  host,
  port,
  secure,
  auth: user ? { user, pass } : undefined,
};

if (!secure) {
  Object.assign(transportOptions, { requireTLS: true });
}

export const transporter = nodemailer.createTransport(transportOptions);

function formatQuantity(quantity: number, unit?: string | null) {
  if (!unit) return String(quantity);
  return `${quantity} ${unit}`.trim();
}

export async function sendResourceRequestMail(to: string, subject: string, text: string, html?: string) {
  return transporter.sendMail({ from, to, subject, text, html });
}

export async function sendRequestStatusUpdateMail(
  to: string,
  {
    orgName,
    resourceName,
    quantity,
    unit,
    status,
    actorName,
    link,
    note,
  }: {
    orgName: string;
    resourceName: string;
    quantity: number;
    unit?: string | null;
    status: string;
    actorName?: string | null;
    link?: string;
    note?: string;
  },
) {
  const quantityLabel = formatQuantity(quantity, unit);
  const actor = actorName && actorName.length > 0 ? actorName : 'An I-Bot manager';
  const subject = `[I-Bot] Request update: ${resourceName} · ${status}`;
  const linkText = link ? `\n\nView this request: ${link}` : '';
  const noteText = note ? `\n\n${note}` : '';
  const text = `${actor} updated a request in ${orgName}.\n\nResource: ${resourceName}\nQuantity: ${quantityLabel}\nStatus: ${status}${noteText}${linkText}`;

  const htmlLink = link ? `<p><a href="${link}">View this request in I-Bot</a></p>` : '';
  const htmlNote = note ? `<p>${note.replace(/\n/g, '<br/>')}</p>` : '';
  const html = `<p>${actor} updated a request in <strong>${orgName}</strong>.</p><ul><li><strong>Resource:</strong> ${resourceName}</li><li><strong>Quantity:</strong> ${quantityLabel}</li><li><strong>Status:</strong> ${status}</li></ul>${htmlNote}${htmlLink}`;

  return transporter.sendMail({ from, to, subject, text, html });
}

export async function sendLoginCodeMail(to: string, code: string) {
  const text = `Your I-Bot sign-in code is ${code}. It expires in 10 minutes.`;
  const html = `<p>Your I-Bot sign-in code is <strong>${code}</strong>.</p><p>It expires in 10 minutes.</p>`;
  return transporter.sendMail({ from, to, subject: 'Your I-Bot sign-in code', text, html });
}

export async function sendPasswordResetMail(to: string, token: string) {
  const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(token)}`;
  const text = `We received a request to reset your I-Bot password.

Reset link: ${resetUrl}

If you did not request this, you can ignore this email.`;
  const html = `<p>We received a request to reset your I-Bot password.</p><p><a href="${resetUrl}">Reset your password</a></p><p>If you did not request this, you can ignore this email.</p>`;
  return transporter.sendMail({ from, to, subject: 'Reset your I-Bot password', text, html });
}

export async function sendEmailVerificationMail(to: string, token: string) {
  const verificationUrl = `${baseUrl}/verify-email?token=${encodeURIComponent(token)}`;
  const text = `Thanks for creating an I-Bot account.

Verify your email: ${verificationUrl}

If you did not create this account, you can ignore this message.`;
  const html = `<p>Thanks for creating an I-Bot account.</p><p><a href="${verificationUrl}">Verify your email address</a></p><p>If you did not create this account, you can ignore this message.</p>`;
  return transporter.sendMail({ from, to, subject: 'Verify your I-Bot email address', text, html });
}

export async function sendOrganizationInviteMail(
  to: string,
  {
    orgName,
    inviteeEmail,
    inviterName,
    alreadyVerified,
  }: { orgName: string; inviteeEmail: string; inviterName?: string; alreadyVerified: boolean }
) {
  const greeter = inviterName && inviterName.length > 0 ? inviterName : 'An I-Bot administrator';
  const actionUrl = alreadyVerified
    ? `${baseUrl}/login?email=${encodeURIComponent(inviteeEmail)}`
    : `${baseUrl}/verify-email?email=${encodeURIComponent(inviteeEmail)}`;
  const subject = `[I-Bot] You're now an admin for ${orgName}`;
  const text = `${greeter} added you as a local admin for ${orgName}.

Get started: ${actionUrl}

If you did not expect this invitation, you can ignore this email.`;
  const html = `<p>${greeter} added you as a local admin for <strong>${orgName}</strong>.</p><p><a href="${actionUrl}">Get started with I-Bot</a></p><p>If you did not expect this invitation, you can ignore this email.</p>`;
  return transporter.sendMail({ from, to, subject, text, html });
}

export async function sendGlobalAdminInviteMail(
  to: string,
  {
    inviteeEmail,
    inviterName,
    alreadyVerified,
  }: { inviteeEmail: string; inviterName?: string; alreadyVerified: boolean }
) {
  const greeter = inviterName && inviterName.length > 0 ? inviterName : 'An I-Bot administrator';
  const actionUrl = alreadyVerified
    ? `${baseUrl}/login?email=${encodeURIComponent(inviteeEmail)}`
    : `${baseUrl}/verify-email?email=${encodeURIComponent(inviteeEmail)}`;
  const subject = `[I-Bot] You're now a global administrator`;
  const text = `${greeter} granted you global administrator access in I-Bot.

Get started: ${actionUrl}

With global permissions you can manage every organization and assign other global admins. If you did not expect this change, contact the I-Bot team immediately.`;
  const html = `<p>${greeter} granted you <strong>global administrator</strong> access in I-Bot.</p><p><a href="${actionUrl}">Get started with I-Bot</a></p><p>With global permissions you can manage every organization and assign other global admins. If you did not expect this change, contact the I-Bot team immediately.</p>`;
  return transporter.sendMail({ from, to, subject, text, html });
}

export async function sendOrganizationMembershipInviteMail(
  to: string,
  {
    orgName,
    role,
    token,
    inviterName,
    message,
  }: {
    orgName: string;
    role: string;
    token: string;
    inviterName?: string | null;
    message?: string | null;
  },
) {
  const inviteUrl = `${baseUrl}/orgs/invite?token=${encodeURIComponent(token)}`;
  const greeter = inviterName && inviterName.length > 0 ? inviterName : 'An I-Bot manager';
  const subject = `[I-Bot] Invitation to join ${orgName}`;
  const roleLabel = role.replace(/_/g, ' ').toLowerCase();
  const extraMessage = message ? `

Message from ${greeter}:
${message}` : '';
  const text = `${greeter} invited you to join ${orgName} as a ${roleLabel} on I-Bot.${extraMessage}

Accept your invitation: ${inviteUrl}

Your invitation link expires in 14 days. If you weren’t expecting this, you can ignore the email.`;
  const htmlMessage = message
    ? `<p><strong>Message from ${greeter}:</strong></p><p>${message.replace(/\n/g, '<br/>')}</p>`
    : '';
  const html = `<p>${greeter} invited you to join <strong>${orgName}</strong> as a ${roleLabel} on I-Bot.</p>${htmlMessage}<p><a href="${inviteUrl}">Accept your invitation</a></p><p>Your invitation link expires in 14 days. If you weren’t expecting this, you can ignore the email.</p>`;
  return transporter.sendMail({ from, to, subject, text, html });
}

export async function sendProjectReminderMail(
  to: string,
  {
    orgName,
    projectName,
    deadlineAt,
    link,
    message,
  }: {
    orgName: string;
    projectName: string;
    deadlineAt?: Date;
    link?: string;
    message?: string;
  }
) {
  const subject = `[I-Bot] ${projectName} · progress reminder`;
  const deadlineText = deadlineAt ? `

Deadline: ${deadlineAt.toDateString()}` : '';
  const linkText = link ? `

View project: ${link}` : '';
  const extra = message ? `

${message}` : '';
  const text = `This is a reminder from ${orgName} to add a progress update for "${projectName}".${deadlineText}${linkText}${extra}`;
  const html = `<p>This is a reminder from <strong>${orgName}</strong> to add a progress update for <strong>${projectName}</strong>.</p>${deadlineAt ? `<p><strong>Deadline:</strong> ${deadlineAt.toDateString()}</p>` : ''}${link ? `<p><a href="${link}">View project</a></p>` : ''}${message ? `<p>${message.replace(/\n/g, '<br/>')}</p>` : ''}`;
  return transporter.sendMail({ from, to, subject, text, html });
}