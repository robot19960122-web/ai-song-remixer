import styles from './StudioStage.module.css';
import {Closing, Container, Section} from '@/components/Layout';
import {uiStringsFor} from '@/lib/ui-strings';
import {remixSample} from '@/lib/remix-sample';
import type {PageSection} from '@/lib/content';
import {InlineCopy} from './ReadingCopy';
import type {NativeRouteProps} from './registry';
import {RemixTool} from './RemixTool';
import {RemixIcon} from './RemixIcon';
import {RemixExamples} from './RemixExamples';
import {PricingPlans} from './PricingPlans';

const icons: Record<string, string[]> = {
  'remix-modes': ['lightning', 'waveform', 'lightning', 'fire', 'sparkle'],
  tool: ['shield-check', 'waveform', 'download-simple'],
  'workflow-fit': ['sparkle', 'file-audio', 'sliders-horizontal'],
};

function HomeFeatureSection({section}: {section: PageSection}) {
  const steps = section.steps;
  const paragraphs = section.body.split(/\n\n+/);
  if (paragraphs.length > 1) {
    return <Section id={section.id} title={section.title} className="home-editorial home-guide">
      <div className="home-guide-copy">{paragraphs.map(text => <p key={text}><InlineCopy text={text} /></p>)}</div>
    </Section>;
  }

  return <Section id={section.id} title={section.title} lead={<InlineCopy text={section.body} />} className="home-editorial">
    {steps ? <ol className="home-feature-grid home-steps remix-four-steps">{steps.map(step => <li key={step.title}><h3>{step.title}</h3><p>{renderCopy(step.body)}</p></li>)}</ol>
      : section.items && <div className={section.id === 'remix-modes' ? 'home-feature-grid home-mode-grid' : 'home-feature-grid'}>
        {section.items.map((item, index) => <article key={item.id ?? item.title} id={item.id}>
        <span className="home-feature-icon"><RemixIcon name={icons[section.id]?.[index] ?? 'waveform'} /></span>
        <h3>{item.title}</h3>
        {section.id==='remix-modes' && item.body.includes(' **Try it with Late Train:**') ? <>
          <p>{renderCopy(item.body.split(' **Try it with Late Train:**')[0])}</p>
          <details><summary>Try this mode with Late Train</summary><p>{renderCopy(item.body.split(' **Try it with Late Train:**')[1])}</p></details>
        </> : <p>{renderCopy(item.body)}</p>}
      </article>)}</div>}
  </Section>;
}

export default function HomePage({content, config}: NativeRouteProps) {
  const closing = content.sections.find(section => section.id === 'remix-now');
  const modes = content.sections.find(section => section.id === 'remix-modes');
  const examples = content.sections.find(section => section.id === remixSample.examplesAnchor);
  const guide = content.sections.filter(section => section.id.endsWith('-guide'));

  const sections = <>
    <Container className="home-stage">
      <h1>{content.h1}</h1>
      <p className="lead"><span className="home-lead-desktop">{renderCopy(content.heroText)}</span><span className="home-lead-mobile">Compare fast and slow edits of your MP3 or WAV. Export classic MP3s free.</span></p>
      <RemixTool strings={uiStringsFor(config.language ?? 'en')} />
      <div className="home-jump-links">
        {modes && <a href="#remix-modes">Compare remix modes <span aria-hidden="true">↓</span></a>}
        {!!examples?.items?.length && <a href={`#${remixSample.examplesAnchor}`} data-sample={remixSample.id}>Listen to before and after <span aria-hidden="true">↓</span></a>}
        <a href="/privacy">Privacy Policy</a>
        <a href="#free-remixing">What’s free <span aria-hidden="true">↓</span></a>
      </div>
    </Container>
    <Container>
      <section id="tools" className={styles.directory}>
        <h2>What do you want to make?</h2>
        <nav className={styles.grid} aria-label="Audio tools">
          <a href="/nightcore-maker"><strong>Nightcore Maker</strong><small>Speed up a track and lift the pitch.</small><span aria-hidden="true">→</span></a>
          <a href="/slowed-reverb"><strong>Slowed and Reverb Maker</strong><small>Slow the beat and add space.</small><span aria-hidden="true">→</span></a>
          <a href="/sped-up-song-maker"><strong>Sped Up Song Maker</strong><small>Make a faster edit at the original pitch.</small><span aria-hidden="true">→</span></a>
          <a href="/audio-speed-changer"><strong>Audio Speed Changer</strong><small>Set a practice tempo for a difficult section.</small><span aria-hidden="true">→</span></a>
          <a href="/bass-booster"><strong>Bass Booster</strong><small>Bring out the kick and bass line.</small><span aria-hidden="true">→</span></a>
          <a href="/song-clip-maker"><strong>Song Clip Maker</strong><small>Cut a hook and fade the edges.</small><span aria-hidden="true">→</span></a>
        </nav>
      </section>
    </Container>
    {modes && <HomeFeatureSection section={modes} />}
    {examples?.items && <Section id={examples.id} title={examples.title} lead={examples.body} className="home-editorial"><RemixExamples items={examples.items} /></Section>}
    {content.sections.filter(section => section !== modes && section !== examples && section !== closing && !guide.includes(section)).map(section => <HomeFeatureSection key={section.id} section={section} />)}
    <Section id="plans" title="AI Song Remixer plans" lead="Start with free classic-mode MP3 downloads. Plus is recommended for more versions, reusable saved presets and monthly WAV exports.">
      <PricingPlans home />
      <a className="pricing-compare-link" href="/pricing#comparison">Compare all plan features <span aria-hidden="true">→</span></a>
    </Section>
    {guide.map(section => <HomeFeatureSection key={section.id} section={section} />)}
    {content.faq?.length ? <Section id="faq" title="AI Song Remixer FAQ" className="home-editorial">
      <div className="home-faq">{content.faq.map(entry => <details key={entry.question}>
        <summary>{entry.question}</summary><p><InlineCopy text={entry.answer} /></p>
      </details>)}</div>
    </Section> : null}
    {closing && <Closing id={closing.id} title={closing.title} line={closing.body} className="home-closing"
      action={<a className="site-button" href="#song-remix">Remix a song</a>} />}
  </>;
  return <main id="main-content">{sections}</main>;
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
