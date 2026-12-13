'use client';

import {useEffect, useRef, useState} from 'react';
import type {Direction} from '@/lib/remix-engine';
import {RemixIcon} from './RemixIcon';

const examples = [
  {direction: 'punch', tempo: 118, strength: 100, volume: 100, icon: 'lightning'},
  {direction: 'warm', tempo: 83, strength: 92, volume: 100, icon: 'fire'},
  {direction: 'clear', tempo: 100, strength: 100, volume: 100, icon: 'sparkle'},
] as const;

export function RemixExamples({items}: {items: {title: string; body: string}[]}) {
  const player = useRef<HTMLAudioElement>(null);
  const cached = useRef(new Map<Direction | 'original', string>());
  const [active, setActive] = useState<string>();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const operation = useRef(0);

  useEffect(() => {
    const urls = cached.current;
    return () => {
      operation.current++;
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  async function preview(example?: (typeof examples)[number]) {
    const audio = player.current;
    if (!audio) return;
    const request = ++operation.current;
    const key = example?.direction ?? 'original';
    let url = cached.current.get(key);
    audio.pause();
    setPending(true);
    setMessage('');
    try {
      if (!url) {
        const {createRemixSample} = await import('@/lib/remix-sample');
        const sample = createRemixSample();
        let clip: Blob = sample;
        if (example) {
          const {decodeSong, renderSong, encodeSongMp3} = await import('@/lib/remix-engine');
          const source = await decodeSong(await sample.arrayBuffer());
          const result = await renderSong(source, example, () => undefined);
          clip = await encodeSongMp3(result, () => undefined);
        }
        if (operation.current !== request) return;
        url = URL.createObjectURL(clip);
        cached.current.set(key, url);
      }
      audio.src = url;
      setActive(example ? items[examples.indexOf(example)]?.title : 'Original');
      await audio.play().catch(() => undefined);
    } catch {
      if (operation.current === request) setMessage('The example could not load. Try again.');
    } finally {
      if (operation.current === request) setPending(false);
    }
  }

  return <div className="example-section">
    <div className="home-feature-grid">
      {examples.map((example, index) => {
        const item = items[index];
        if (!item) return null;
        return <article key={example.direction}>
          <span className="home-feature-icon"><RemixIcon name={example.icon} /></span>
          <h3>{item.title}</h3><p>{renderCopy(item.body)}</p>
          <p className="example-settings">{example.tempo}% tempo · {example.strength}% dynamics</p>
          <button type="button" aria-controls="example-audio" aria-pressed={active === item.title} disabled={pending} onClick={() => { void preview(example); }}><RemixIcon name="play" /> Play {item.title}</button>
        </article>;
      })}
    </div>
    <div className="example-transport">
      <button type="button" aria-controls="example-audio" aria-pressed={active === 'Original'} disabled={pending} onClick={() => { void preview(); }}>Play original</button>
      <audio id="example-audio" ref={player} controls hidden={!active} preload="none" aria-label={active ? `${active} example` : 'Remix example'} />
      <span role="status">{pending ? 'Preparing audio…' : message || active}</span>
    </div>
  </div>;
}


function renderCopy(value: string) {
  const text = String(value ?? "");
  const chunks = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/g);
  return chunks.map((chunk, index) => {
    const bold = /^\*\*([^*]+)\*\*$/.exec(chunk);
    if (bold) return <strong key={index}>{bold[1]}</strong>;
    const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(chunk);
    if (!link) return chunk;
    const label = link[1];
    const href = link[2];
    if (href.startsWith("https://")) {
      return <a key={index} href={href} data-prose-link="" rel="nofollow noopener" target="_blank">{label}</a>;
    }
    return <a key={index} href={href} data-prose-link="">{label}</a>;
  });
}
