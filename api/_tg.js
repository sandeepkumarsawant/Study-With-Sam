// Telegram bot helper. Needs TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in Vercel.
import { createHash } from 'crypto';

export const token = () => process.env.TELEGRAM_BOT_TOKEN;
export const ready = () => !!(token() && process.env.TELEGRAM_CHAT_ID);
// Secret that Telegram sends back with every webhook call
export const secret = () => createHash('sha256').update('study-room:' + token()).digest('hex');

export async function tg(method, body) {
  const form = body instanceof FormData;
  const r = await fetch(`https://api.telegram.org/bot${token()}/${method}`, {
    method: 'POST',
    headers: form ? undefined : { 'content-type': 'application/json' },
    body: form ? body : JSON.stringify(body)
  });
  const j = await r.json();
  if (!j.ok) throw new Error('Telegram: ' + j.description);
  return j.result;
}

// A failed alert must not break the request itself
export const notify = text => ready() ? tg('sendMessage', { chat_id: process.env.TELEGRAM_CHAT_ID, text }).catch(e => console.error(e.message)) : null;
