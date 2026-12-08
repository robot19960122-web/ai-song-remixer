import { Section } from '@/components/Layout';
import type { NativeRouteProps } from './registry.tsx';
import { CopySection } from './ReadingCopy.tsx';

export default function PrivacyPage({ content }: NativeRouteProps) {
  return <main id="main-content" className="legal-page">
    <Section id="policy" level={1} title={content.h1} lead={content.heroText} band />
    {content.sections.map(section => <CopySection key={section.id} section={section} />)}
  </main>;
}
