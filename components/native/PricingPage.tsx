import {Container, Section} from '@/components/Layout';
import {InlineCopy, CopySection} from './ReadingCopy';
import {PricingPlans} from './PricingPlans';
import type {NativeRouteProps} from './registry';

export default function PricingPage({content}: NativeRouteProps) {
  return <main id="main-content" className="pricing-page">
    <section id="pricing" className="pricing-stage" aria-labelledby="pricing-title">
      <Container>
        <div className="pricing-intro">
          <h1 id="pricing-title">{content.h1}</h1>
          <p className="lead">{content.heroText}</p>
        </div>
        <div id="plans"><PricingPlans /></div>
      </Container>
    </section>
    <Section title="Hear the difference">
      <p><a href="/#listen-to-an-example">Listen to before and after</a> before choosing a plan.</p>
    </Section>
    {content.sections.filter(section => section.id !== 'plans').map(section => section.id === 'faq' ? (
      <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
        {content.faq?.map(item => <details key={item.question}><summary>{item.question}</summary><p><InlineCopy text={item.answer} /></p></details>)}
      </Section>
    ) : <CopySection key={section.id} section={section} />)}
  </main>;
}
