import webpush from 'web-push';
import type { Client } from '@libsql/client';

let configured = false;

// Server-only. VAPID keys live in Vercel env vars, never in the repo.
export function getWebPush(): typeof webpush {
  if (!configured) {
    const pub = process.env.VAPID_PUBLIC_KEY;
    const priv = process.env.VAPID_PRIVATE_KEY;
    const subject = process.env.VAPID_SUBJECT;
    if (!pub || !priv || !subject) {
      console.error('VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT are not set');
      throw new Error('Server misconfigured');
    }
    webpush.setVapidDetails(subject, pub, priv);
    configured = true;
  }
  return webpush;
}

let tableReady: Promise<void> | null = null;
export function ensurePushTable(db: Client): Promise<void> {
  if (!tableReady) {
    tableReady = db
      .execute(
        `create table if not exists push_subscriptions (
           id integer primary key autoincrement,
           user_id text not null,
           endpoint text not null unique,
           p256dh text not null,
           auth text not null,
           language text,
           created_at text default current_timestamp
         )`
      )
      .then(() => undefined)
      .catch((e) => {
        tableReady = null;
        throw e;
      });
  }
  return tableReady;
}