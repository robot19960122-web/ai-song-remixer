import type {ReactNode} from 'react';
import {Section, Closing} from '@/components/Layout';
import {guides} from '@/lib/creator-guides';
import {GuideAudio} from './GuideAudio';
import styles from './CreatorGuides.module.css';
export {guides};

export function CreatorGuide({slug, plans}: {slug:string; plans: ReactNode}) {
  const page = guides.find(entry=>entry.slug===slug);
  if (!page) throw new Error('Unknown tool guide');
  return <>
    <nav className="home-jump-links" aria-label="Guide sections">
      <a href="#examples">Hear examples ↓</a>
      <a href="#how-it-works">How it works ↓</a>
      <a href="#plans">Export options ↓</a>
      <a href="#faq">FAQ ↓</a>
    </nav>
    {page.sections.map(({id,title,items})=>
      <Section id={id} title={title} key={id} className="home-editorial">
        {id==='examples' ? <GuideAudio slug={slug} items={items}/> :
          <div className={id==='listening-notes'?styles.notes:styles.rows}>
            {items.map(({title,body},index)=>
              <article key={title}>
                {id==='how-it-works' && <span aria-hidden="true" className={styles.index}>0{index+1}</span>}
                <h3>{title}</h3><p>{body}</p>
              </article>
            )}
          </div>}
      </Section>
    )}
    <Section id="plans" title={page.keyword+' export options'} lead={page.plansIntro}>
      {plans}
      <a className="pricing-compare-link" href="/pricing#comparison">Compare plans and export limits →</a>
    </Section>
    <Section id="faq" title={page.keyword+' FAQ'} className="home-editorial">
      <div className="home-faq">{page.faq.map(({question,answer})=>
        <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
      </div>
    </Section>
    <Section id="related-tools" title="Explore more audio tools" className="home-editorial">
      <nav aria-label="Related tools" className={styles.links}>
        <a href="/">AI Song Remixer</a>
        {guides.filter(item=>item.slug!==slug).map(item=><a key={item.slug} href={'/'+item.slug}>{item.keyword}</a>)}
      </nav>
    </Section>
    <Closing id="create" title={'Try the '+page.keyword} line={page.closing} className="home-closing"
      action={<a className="site-button" href="#studio">{page.action}</a>}/>
  </>;
}
