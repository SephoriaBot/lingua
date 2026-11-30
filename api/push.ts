import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUser } from './_lib/auth.js';
import { getDb } from './_lib/db.js';
import { HttpError, isGuestId } from './_lib/core.js';
import { bodyOf, guard, sendError } from './_lib/http.js';
import { ensurePushTable } from './_lib/push.js';

// Push endpoints are always https URLs; cap the sizes so nobody can stuff the table.
function str(v: unknown, name: string, max: number): string {
  if (typeof v !== 'string' || v.length < 1 || v.length > max) {
    throw new HttpError(400, `Invalid ${name}`);
  }
  return v;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!guard(req, res)) return;
  try {
    const userId = await requireUser(req);
    if (isGuestId(userId)) throw new HttpError(403, 'Sign in to turn on reminders');
    const body = bodyOf(req);
    const db = getDb();
    await ensurePushTable(db);

    if (body.action === 'subscribe') {
      const endpoint = str(body.endpoint, 'endpoint', 1000);
      if (!endpoint.startsWith('https://')) throw new HttpError(400, 'Invalid endpoint');
      const p256dh = str(body.p256dh, 'p256dh', 300);
      const auth = str(body.auth, 'auth', 100);
      // The same device can be re-subscribed or switch accounts; the endpoint is the key.
      await db.execute({
        sql: `insert into push_subscriptions (user_id, endpoint, p256dh, auth)
              values (?, ?, ?, ?)
              on conflict(endpoint) do update set
                user_id = excluded.user_id,
                p256dh = excluded.p256dh,
                auth = excluded.auth`,
        args: [userId, endpoint, p256dh, auth],
      });
      res.status(200).json({ ok: true });
      return;
    }

    if (body.action === 'unsubscribe') {
      const endpoint = str(body.endpoint, 'endpoint', 1000);
      await db.execute({
        sql: 'delete from push_subscriptions where endpoint = ? and user_id = ?',
        args: [endpoint, userId],
      });
      res.status(200).json({ ok: true });
      return;
    }

    throw new HttpError(400, 'Unknown action');
  } catch (e) {
    sendError(res, e);
  }
}