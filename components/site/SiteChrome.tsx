'use client';
import {FeaturedDirectories} from './FeaturedDirectories';
import { usePathname } from 'next/navigation';
import {GooglePrompt} from '@/components/GooglePrompt';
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
      <details className="site-menu"><summary>{ui.menu}</summary><nav aria-label={ui.primary}>{links}</nav></details>
      <AccountArea className="site-login" />
    </Container></header>
    {currentPath!=='/account' && <GooglePrompt/>}
  </>;
}

export function SiteFooter({config}: {config: SiteConfig}) {
  return <footer className="site-footer" data-chrome="site">
    <Container>
      <div className="site-footer-groups">
        <div className="site-footer-brand">
          <a className="site-brand" href="/">{config.brandLogo && <img src={config.brandLogo} alt="" width={32} height={32} />}{config.brandName}</a>
          {config.footerSlogan && <p>{config.footerSlogan}</p>}
          <small>{config.domain}</small>
        </div>
        {config.footerGroups?.map(group => <nav key={group.title} aria-label={group.title}>
          <strong>{group.title}</strong>
          {group.links.map(link => <a key={link.href} href={link.href}>{link.label}</a>)}
        </nav>)}
      </div>
      <div className="site-footer-bottom">
        {config.contactEmail && <a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a>}
        <a href="https://www.aitoolzdir.com" target="_blank" rel="noopener noreferrer">AI Toolz Dir</a>
        <small>© {new Date().getUTCFullYear()} {config.brandName}. All rights reserved.</small>
        {config.footerNote && <small>{config.footerNote}</small>}
      </div>
      <FeaturedDirectories/>
    </Container>
  </footer>;
}
