'use client';

import {useState} from 'react';
import type {Clip} from '@/lib/remix-clip';
import {targetClip} from '@/lib/creator-workflow';
import css from './CreatorControls.module.css';

export function TargetLength({duration, tempo, clip, disabled, apply}: {
  duration: number; tempo: number; clip?: Clip; disabled: boolean; apply: (next: Clip) => void;
}) {
  const [custom, setCustom] = useState('10');
  const [notice, setNotice] = useState('');
  const available = (duration - (clip?.start ?? 0)) * 100 / tempo;
  const actual = (clip ? clip.end - clip.start : duration) * 100 / tempo;
  function useLength(seconds: number) {
    if (!Number.isFinite(seconds) || seconds < .5) {
      setNotice('Choose at least half a second.');
      return;
    }
    setNotice(available < seconds ? 'The recording ends sooner. Selected all remaining audio.' : '');
    apply(targetClip(duration, tempo, seconds, clip));
  }
  return <div className={css.duration} aria-label="Target length" role="group">
    <div>
      <strong>Target length</strong> · <output>{actual.toFixed(2)} s</output>
      <p>Cut from {(clip?.start ?? 0).toFixed(2)} s at the current speed. Changing speed changes the result.</p>
      {notice && <p role="status">{notice}</p>}
    </div>
    <div className={css.row}>
      {[15,30,60].map(value => <button disabled={disabled} type="button" key={value} onClick={() => useLength(value)}>{value}s</button>)}
      <input disabled={disabled} type="number" min={.5} step="any" aria-label="Custom seconds" value={custom} onChange={event => setCustom(event.target.value)} />
      <button disabled={disabled} type="button" onClick={() => useLength(Number(custom))}>Set seconds</button>
    </div>
  </div>;
}
