import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getDb } from './_lib/db.js';
import { getLessonState, localDate } from './_lib/core.js';
import { ensurePushTable, getWebPush } from './_lib/push.js';

// Called once a day by Vercel Cron (see vercel.json). Vercel sends
// "Authorization: Bearer <CRON_SECRET>", so nobody else can trigger it.
export default async function handler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  try {
    const db = getDb();
    await ensurePushTable(db);
    const push = getWebPush();

    const subs = (await db.execute('select id, user_id, endpoint, p256dh, auth from push_subscriptions'))
      .rows as any[];

    const today = localDate('UTC');
    const dayNumber = Math.floor(Date.now() / 86400000);
    const dead: number[] = [];
    let sent = 0;

    // One word per user per day, even if they have several devices.
    const wordByUser = new Map<string, { title: string; body: string } | null>();

    for (const s of subs) {
      const userId = String(s.user_id);
      if (!wordByUser.has(userId)) {
        wordByUser.set(userId, await pickWord(db, userId, today, dayNumber));
      }
      const word = wordByUser.get(userId);
      if (!word) continue;

      try {
        await push.sendNotification(
          { endpoint: String(s.endpoint), keys: { p256dh: String(s.p256dh), auth: String(s.auth) } },
          JSON.stringify({ title: word.title, body: word.body, url: '/' }),
          { TTL: 60 * 60 * 12 }
        );
        sent++;
      } catch (e: any) {
        // 404/410 = the device unsubscribed or the app was removed.
        if (e?.statusCode === 404 || e?.statusCode === 410) dead.push(Number(s.id));
        else console.error('push failed', e?.statusCode);
      }
    }

    for (const id of dead) {
      await db.execute({ sql: 'delete from push_subscriptions where id = ?', args: [id] });
    }
    res.status(200).json({ subscriptions: subs.length, sent, removed: dead.length });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Something went wrong' });
  }
}

// Picks a word from lessons the learner has already unlocked, so a notification
// never gives away locked content. Skips sign/video cards (text-only notifications).
async function pickWord(
  db: ReturnType<typeof getDb>,
  userId: string,
  today: string,
  dayNumber: number
): Promise<{ title: string; body: string } | null> {
  let langs = (
    await db.execute({
      sql: `select ul.language_id from user_languages ul
            join languages l on l.id = ul.language_id
            where ul.user_id = ? order by ul.position`,
      args: [userId],
    })
  ).rows.map((r: any) => String(r.language_id));

  if (langs.length === 0) {
    const st = (
      await db.execute({
        sql: 'select active_language_id from user_settings where user_id = ?',
        args: [userId],
      })
    ).rows[0] as any;
    if (st?.active_language_id) langs = [String(st.active_language_id)];
  }
  if (langs.length === 0) return null;

  // Rotate through their languages day by day.
  const languageId = langs[dayNumber % langs.length];
  const lang = (
    await db.execute({
      sql: 'select name, flag_emoji from languages where id = ?',
      args: [languageId],
    })
  ).rows[0] as any;
  if (!lang) return null;

  const { unlockedDay } = await getLessonState(db, userId, languageId, today);
  const cards = (
    await db.execute({
      sql: `select c.front, c.back, c.pinyin, c.romaji from cards c
            join decks d on d.id = c.deck_id
            where d.language_id = ? and d.sort_order <= ?
              and (c.media_url is null or trim(c.media_url) = '')
              and c.front is not null and trim(c.front) != ''
              and c.back is not null and trim(c.back) != ''
            order by c.id`,
      args: [languageId, unlockedDay],
    })
  ).rows as any[];
  if (cards.length === 0) return null;

  const card = cards[Math.floor(dayNumber / langs.length) % cards.length];
  const reading = card.pinyin || card.romaji;
  const flag = lang.flag_emoji ? `${lang.flag_emoji} ` : '';
  return {
    title: `${flag}${lang.name} word of the day`,
    body: `${card.front}${reading ? ` (${reading})` : ''} — ${card.back}`,
  };
}