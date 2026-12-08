'use client';

import { useRef, useState } from 'react';
import { formatMessage, type UiStrings } from '@/lib/ui-strings';

export function RemixPlayer({ kind, src, duration, strings: t }: {kind: 'original' | 'remix'; src: string; duration: number; strings: UiStrings}) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [error, setError] = useState(false);
  const original = kind === 'original';
  const action = original ? (playing ? t.pauseOriginal : t.playOriginal) : (playing ? t.pauseRemix : t.playRemix);
  return <div className="remix-player">
    <p>{formatMessage(original ? t.originalLength : t.remixLength, { seconds: duration.toFixed(1) })}</p>
    <audio ref={ref} src={src} preload="metadata" onPlay={event => {
      const audio = event.currentTarget;
      audio.closest('[data-tool-output]')?.querySelectorAll('audio').forEach(other => { if (other !== audio) other.pause(); });
      setPlaying(true);
    }} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onTimeUpdate={event => setTime(event.currentTarget.currentTime)} />
    <button type="button" data-playing={playing} onClick={() => {
      const audio = ref.current;
      if (!audio) return;
      setError(false);
      if (audio.paused) void audio.play().catch(() => setError(true));
      else audio.pause();
    }}>{action}</button>
    <input type="range" data-seek={kind} aria-label={original ? t.seekOriginal : t.seekRemix} min={0} max={Math.max(.1, Math.floor(duration * 10) / 10)} step={.1} aria-valuenow={Math.floor(time * 10) / 10} value={Math.floor(time * 10) / 10} onChange={event => {
      const position = event.currentTarget.valueAsNumber;
      if (ref.current) ref.current.currentTime = position;
      setTime(position);
    }} />
    {error && <p role="alert">{t.playbackFailed}</p>}
  </div>;
}
