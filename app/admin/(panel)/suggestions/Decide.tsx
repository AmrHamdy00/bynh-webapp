'use client';
import { useState, useTransition } from 'react';
import { decideAction } from './actions';

/** Approve / reject buttons. The result is read from the action's return value (not form state), because approving
 *  refreshes the page and removes this card before a form could show anything. */
export function Decide({ id }: { id: number }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState('');
  const run = (decision: 'approve' | 'reject') => start(async () => {
    const f = new FormData(); f.set('id', String(id)); f.set('decision', decision);
    const r = await decideAction(undefined, f);
    if (r?.go) window.location.assign(r.go); else setError(r?.error || 'تعذّر التنفيذ.');
  });
  return (
    <div>
      {error && <div className="msg err" role="alert">{error}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn btn-p btn-sm" type="button" disabled={pending} onClick={() => run('approve')}>{pending ? 'جارٍ…' : 'موافقة وتطبيق'}</button>
        <button className="btn btn-s btn-sm" type="button" disabled={pending} onClick={() => run('reject')}>رفض</button>
      </div>
    </div>
  );
}
