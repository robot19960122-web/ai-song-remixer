'use client';

import type {MouseEvent} from 'react';

export function HomeClosingLink({href, label}: {href: string; label: string}) {
  function returnToTool(event: MouseEvent<HTMLAnchorElement>) {
    if (href !== '/#tool' || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const tool = document.getElementById('song-remix');
    if (!tool) return;

    // The approved #tool ID also names the first reading section, below the instrument.
    event.preventDefault();
    if (window.location.hash !== '#tool') window.history.pushState(null, '', href);
    tool.scrollIntoView({block: 'start'});
    tool.querySelector<HTMLElement>('button:not([disabled])')?.focus({preventScroll: true});
  }

  return (
    <a
      className="inline-flex min-h-11 items-center rounded-md bg-accent px-4 py-2 font-semibold text-white no-underline hover:bg-accent-ink"
      href={href}
      onClick={returnToTool}
    >
      {label}
    </a>
  );
}
