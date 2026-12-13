import { Closing, Section } from '@/components/Layout';
import type { NativeRouteProps } from './registry';
import { CopySection } from './ReadingCopy';

export default function AboutPage({ content }: NativeRouteProps) {
  return (
    <main id="main-content" className="about-page">
      <Section id="about" level={1} title={content.h1} lead={content.heroText} band />
      {content.sections.map(section => <CopySection key={section.id} section={section} />)}
      {content.ctas.map(cta => (
        <Closing key={cta.href} title={cta.label} action={(
          <a className="remix-button" href={cta.href}>{cta.label}</a>
        )} />
      ))}
    </main>
  );
}
