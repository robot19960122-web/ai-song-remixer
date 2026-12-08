'use client';

import { useRef, useState } from 'react';
import { formatMessage, type UiStrings } from '@/lib/ui-strings';

export function RemixPlayer({ kind, src, duration, strings: t }: {kind: 'original' | 'remix'; src: string; duration: number; strings: UiStrings}) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [error, setError] = useState(false);
  const original = kind === 'original';
  const seekMax = Math.max(.1, Math.floor(duration * 10) / 10);
  // Media timestamps can land just below the requested tenth of a second.
  const seekTime = Math.min(seekMax, Math.round(time * 10) / 10);
  function seek(position: number) {
    if (ref.current) ref.current.currentTime = position;
    setTime(position);
  }
  const action = original ? (playing ? t.pauseOriginal : t.playOriginal) : (playing ? t.pauseRemix : t.playRemix);
  return <div className="remix-player">
    <p>{formatMessage(original ? t.originalLength : t.remixLength, { seconds: duration.toFixed(1) })}</p>
    <audio ref={ref} src={src} preload="metadata" onPlay={event => {
      const audio = event.currentTarget;
      audio.closest('[data-tool-output]')?.querySelectorAll('audio').forEach(other => { if (other !== audio) other.pause(); });
      setPlaying(true);
    }} onPause={event => {
      setPlaying(false);
      setTime(event.currentTarget.currentTime);
    }} onEnded={event => {
      setPlaying(false);
      setTime(event.currentTarget.currentTime);
    }} onTimeUpdate={event => {
      const audio = event.currentTarget;
      if (!audio.paused) setTime(audio.currentTime);
    }} />
    <button type="button" data-playing={playing} onClick={() => {
      const audio = ref.current;
      if (!audio) return;
      setError(false);
      if (audio.paused) void audio.play().catch(() => setError(true));
      else audio.pause();
    }}>{action}</button>
    <input type="range" data-seek={kind} aria-label={original ? t.seekOriginal : t.seekRemix} min={0} max={seekMax} step={.1} aria-valuenow={seekTime} value={seekTime} onChange={event => seek(event.currentTarget.valueAsNumber)} onKeyDown={event => {
      const current = event.currentTarget.valueAsNumber;
      let next: number;
      switch (event.key) {
        case 'Home': next = 0; break;
        case 'End': next = seekMax; break;
        case 'ArrowUp':
        case 'ArrowRight': next = current + .1; break;
        case 'ArrowDown':
        case 'ArrowLeft': next = current - .1; break;
        default: return;
      }
      event.preventDefault();
      seek(Math.max(0, Math.min(seekMax, Math.round(next * 10) / 10)));
    }} />
    {error && <p role="alert">{t.playbackFailed}</p>}
  </div>;
}
