import 'server-only';

// Email goes out through Resend. Until RESEND_API_KEY is set, nothing can be sent and the
// "email me a code" option stays hidden.
const KEY = () => process.env.RESEND_API_KEY || '';
const FROM = () => process.env.MAIL_FROM || 'Pastworthy <hello@pastworthy.com>';

export const mailReady = () => Boolean(KEY());

export interface Attachment {
  filename: string;
  content: string; // base64
}

export async function sendMail(to: string, subject: string, text: string, html: string, more?: { attachments?: Attachment[]; replyTo?: string }): Promise<void> {
  if (!mailReady()) throw new Error('mail not configured');
  const r = await fetch(process.env.RESEND_URL || 'https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${KEY()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM(), to: [to], subject, text, html, ...(more?.attachments?.length ? { attachments: more.attachments } : {}), ...(more?.replyTo ? { reply_to: more.replyTo } : {}) }),
  });
  if (!r.ok) throw new Error(`mail failed ${r.status}: ${(await r.text()).slice(0, 300)}`);
}
