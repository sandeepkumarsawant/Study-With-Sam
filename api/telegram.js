import { db, decideOrder } from './_db.js';
import { token, secret, tg } from './_tg.js';

export default async function handler(req, res) {
  if (req.method !== 'POST' || !token() || req.headers['x-telegram-bot-api-secret-token'] !== secret()) return res.status(403).end();
  const { message, callback_query: tap } = req.body || {};
  try {
    if (message?.text?.startsWith('/start')) {
      await tg('sendMessage', { chat_id: message.chat.id, text: `Your chat ID is ${message.chat.id}` });
    } else if (tap) {
      // Only the admin chat can approve payments
      if (String(tap.message?.chat?.id) !== String(process.env.TELEGRAM_CHAT_ID)) return res.status(200).end();
      const [kind, id] = String(tap.data).split(':');
      const { sql } = await db();
      const order = await decideOrder(sql, Number(id), kind === 'ok', 'telegram');
      const text = order ? `${kind === 'ok' ? '✅ Approved' : '❌ Rejected'}: ${order.student}, ${order.plan}, UTR ${order.utr}` : 'Already handled';
      await tg('answerCallbackQuery', { callback_query_id: tap.id, text });
      if (order) await tg('editMessageCaption', { chat_id: tap.message.chat.id, message_id: tap.message.message_id, caption: text });
    }
  } catch (e) {
    console.error(e);
  }
  res.status(200).end();
}
