import { Section } from '@/components/Layout';
import { InlineCopy, CopySection } from './ReadingCopy';
import { PricingPlans } from './PricingPlans';
import type { NativeRouteProps } from './registry';

export default function PricingPage({content}: NativeRouteProps) {
  return <main id="main-content">
    <Section level={1} id="pricing" title={content.h1} lead={content.heroText} className="pricing-intro" />
    {content.sections.map(section => section.id === 'plans' ? (
      <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
        <PricingPlans items={section.items ?? []} free={content.ctas[0]} />
      </Section>
    ) : section.id === 'faq' ? (
      <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
        {content.faq?.map(item => <details key={item.question}><summary>{item.question}</summary><p><InlineCopy text={item.answer} /></p></details>)}
      </Section>
    ) : <CopySection key={section.id} section={section} />)}
  </main>;
}
