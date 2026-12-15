import {Container, Section} from '@/components/Layout';
import {remixSample} from '@/lib/remix-sample';
import {InlineCopy, CopySection} from './ReadingCopy';
import {PricingPlans} from './PricingPlans';
import type {NativeRouteProps} from './registry';

export default function PricingPage({content}: NativeRouteProps) {
  return <main id="main-content" className="pricing-page">
    <section id="pricing" className="pricing-stage" aria-labelledby="pricing-title">
      <Container>
        <div className="pricing-intro">
          <h1 id="pricing-title">{content.h1}</h1>
          <p className="lead">{renderCopy(content.heroText)}</p>
        </div>
        <div id="plans">
          <p><a href={`/#${remixSample.examplesAnchor}`} data-sample={remixSample.id}>Listen to before and after</a></p>
          <PricingPlans />
        </div>
      </Container>
    </section>
    {content.sections.filter(section => section.id !== 'plans').map(section => section.id === 'faq' ? (
      <Section key={section.id} id={section.id} title={section.title} lead={section.body}>
        {content.faq?.map(item => <details key={item.question}><summary>{item.question}</summary><p><InlineCopy text={item.answer} /></p></details>)}
      </Section>
    ) : <CopySection key={section.id} section={section} />)}
  </main>;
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
