'use client';

import type {MouseEvent} from 'react';

export function HomeClosingLink({href, label}: {href: string; label: string}) {
  function returnToTool(event: MouseEvent<HTMLAnchorElement>) {
    if (href !== '/#song-remix' || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const tool = document.getElementById('song-remix');
    if (!tool) return;

    event.preventDefault();
    if (window.location.hash !== '#song-remix') window.history.pushState(null, '', href);
    tool.scrollIntoView({block: 'start'});
    tool.querySelector<HTMLElement>('button:not([disabled])')?.focus({preventScroll: true});
  }

  return (
    <a
      className="site-button"
      href={href}
      onClick={returnToTool}
    >
      {label}
    </a>
  );
}
