import {Container} from '@/components/Layout';
import {uiStringsFor} from '@/lib/ui-strings';
import type {NativeRouteProps} from './registry.tsx';
import {RemixTool} from './RemixTool.tsx';

export default function HomePage({content, config}: NativeRouteProps) {
  return <main id="main-content"><Container className="home-stage"><h1>{content.h1}</h1><p className="lead">{renderCopy(content.heroText)}</p><RemixTool strings={uiStringsFor(config.language ?? 'en')} /></Container></main>;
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
