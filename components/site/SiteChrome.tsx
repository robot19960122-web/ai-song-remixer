'use client';
import { usePathname } from 'next/navigation';
import { AccountArea } from '@/components/AccountArea';
import { Container } from '@/components/Layout';
import type { SiteConfig } from '@/lib/site-config';
import { chromeUi as ui } from '@/lib/ui-strings';

const normalize = (path: string) => path.replace(/\/+$/, '') || '/';

export function SiteHeader({config}: {config: SiteConfig}) {
  const currentPath = usePathname() ?? '/';
  const links = config.nav.map(({href, label}) => <a key={href} href={href} aria-current={normalize(href) === normalize(currentPath) ? 'page' : undefined}>{label}</a>);
  return <>
    <a className="site-skip" href="#main-content">{ui.skip}</a>
    <header className="site-header" data-chrome="site"><Container className="site-header-row">
      <a className="site-brand" href="/">{config.brandLogo && <img src={config.brandLogo} alt="" width={32} height={32} />}{config.brandName}</a>
      <nav className="site-nav" aria-label={ui.primary}>{links}</nav>
      <AccountArea className="site-login" />
      <details className="site-menu"><summary>{ui.menu}</summary><nav aria-label={ui.primary}>{links}</nav></details>
    </Container></header>
  </>;
}

export function SiteFooter({config}: {config: SiteConfig}) {
  return <footer className="site-footer" data-chrome="site"><Container><div className="site-footer-groups">
    <div><strong>{config.brandName}</strong></div>
    {config.footerGroups?.map(group => <div key={group.title}><strong>{group.title}</strong>{group.links.map(link => <a key={link.href} href={link.href}>{link.label}</a>)}</div>)}
  </div>{config.footerNote && <p>{config.footerNote}</p>}</Container></footer>;
}
