import { Section } from '@/components/Layout';
import { supportUi as ui } from '@/lib/ui-strings';
import { CopySection } from './ReadingCopy.tsx';
import { ContactForm } from './ContactForm.tsx';
import type { NativeRouteProps } from './registry.tsx';

export default function ContactPage({content}: NativeRouteProps) {
  return <main id="main-content">
    <Section id="support" level={1} title={content.h1} lead={content.heroText} aside={<ContactForm />}>
      {content.ctas.map(cta => <p key={cta.href}><a href={cta.href}>{cta.label}</a></p>)}
      {!content.ctas.length && <p><a href="/">{ui.back}</a></p>}
    </Section>
    {content.sections.map(section => <CopySection key={section.id} section={section} />)}
  </main>;
}
