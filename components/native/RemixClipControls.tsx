'use client';

import {minClipLength, type Clip} from '@/lib/remix-clip';

export function RemixClipControls({open, clip, duration, loop, onRange, onFade, onPlay, onLoop, onClear, onToggle}: {
  open?:boolean; clip?: Clip; duration: number; loop: boolean;
  onRange: (start: number, end: number) => void;
  onFade: (edge: 'fadeIn' | 'fadeOut', seconds: number) => void;
  onPlay: () => void; onLoop: () => void; onClear: () => void; onToggle: (open: boolean) => void;
}) {
  const {start = 0, end = duration, fadeIn = 0, fadeOut = 0} = clip ?? {};
  const minimum = minClipLength(duration);
  return <details open={open} className="remix-clip" onToggle={event => onToggle(event.currentTarget.open)}>
    <summary>Select a clip {clip && <span>{start.toFixed(2)}–{end.toFixed(2)} s</span>}</summary>
    <p>Drag across the waveform or adjust the start and end below. Play the clip once or loop it to fine-tune the cut and fades.</p>
    <div className="remix-clip-fields">
      <label>Start <output>{start.toFixed(2)} s</output>
        <input type="range" data-clip-start step="any" min={0} max={Math.max(0, end - minimum)} value={start}
          aria-valuetext={`${start.toFixed(2)} seconds`} onChange={event => onRange(event.currentTarget.valueAsNumber, end)} />
      </label>
      <label>End <output>{end.toFixed(2)} s</output>
        <input type="range" data-clip-end step="any" min={Math.min(start + minimum, duration)} max={duration} value={end}
          aria-valuetext={`${end.toFixed(2)} seconds`} onChange={event => onRange(start, event.currentTarget.valueAsNumber)} />
      </label>
      {([['fadeIn', 'Fade in', fadeIn], ['fadeOut', 'Fade out', fadeOut]] as const).map(([edge, label, value]) =>
        <label key={edge}>{label} <output>{value.toFixed(1)} s</output>
          <input type="range" data-clip-fade={edge} step=".1" min={0} max={3} value={value} disabled={!clip}
            aria-valuetext={`${value.toFixed(1)} seconds`} onChange={event => onFade(edge, event.currentTarget.valueAsNumber)} />
        </label>)}
    </div>
    <div className="remix-clip-actions">
      <button type="button" disabled={!clip} onClick={onPlay}>Play clip once</button>
      <button type="button" aria-pressed={loop} disabled={!clip} onClick={onLoop}>Loop clip</button>
      <button type="button" className="remix-quiet" disabled={!clip} onClick={onClear}>Clear clip</button>
    </div>
  </details>;
}
