import { useEffect, useState } from 'react';
import { useUser } from '@clerk/clerk-react';
import { disablePush, enablePush, getPushState, type PushState } from '../lib/push';

// "Daily word" reminder switch. Only shown to signed-in learners (not demo guests).
export function NotificationToggle() {
  const { isSignedIn } = useUser();
  const [state, setState] = useState<PushState>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isSignedIn) return;
    getPushState().then(setState);
  }, [isSignedIn]);

  if (!isSignedIn || state === 'loading' || state === 'unsupported') return null;

  async function toggle() {
    setBusy(true);
    setError('');
    try {
      setState(state === 'on' ? await disablePush() : await enablePush());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  let note = 'A new word and its translation, every morning.';
  if (state === 'ios-install') {
    note = 'On iPhone, tap Share → Add to Home Screen, then open Lingua from there to turn this on.';
  } else if (state === 'denied') {
    note = 'Notifications are blocked. Allow them for this site in your browser settings.';
  }

  return (
    <div
      className="card-surface"
      style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 20 }}
    >
      <span style={{ fontSize: '1.6rem' }} aria-hidden="true">
        🔔
      </span>
      <div style={{ flex: 1 }}>
        <div className="deck-title">Word of the day</div>
        <div style={{ opacity: 0.6, fontSize: '0.85rem' }}>{note}</div>
        {error && <div style={{ color: 'crimson', fontSize: '0.85rem' }}>{error}</div>}
      </div>
      {(state === 'on' || state === 'off') && (
        <button className="btn-secondary" onClick={toggle} disabled={busy}>
          {busy ? '…' : state === 'on' ? 'Turn off' : 'Turn on'}
        </button>
      )}
    </div>
  );
}