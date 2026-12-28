import {Container} from '@/components/Layout';
import {uiStringsFor} from '@/lib/ui-strings';
import {CreatorGuide} from './CreatorGuides';
import {PricingPlans} from './PricingPlans';
import {RemixTool} from './RemixTool';
import type {NativeRouteProps} from './registry';
import styles from './StudioStage.module.css';

export default function CreatorPage({route,content,config}:NativeRouteProps){
  return <main id="main-content">
    <Container className="home-stage">
      <nav className={styles.crumb} aria-label="Breadcrumb"><a href="/">AI Song Remixer</a> / <a href="/#tools">Tools</a></nav>
      <h1 id="studio" className={styles.anchor}>{content.h1}</h1>
      <p className="lead">{content.heroText}</p>
      <RemixTool strings={uiStringsFor(config.language??'en')} toolSlug={route.contentKey}/>
    </Container>
    <CreatorGuide slug={route.contentKey} plans={<PricingPlans home/>}/>
  </main>;
}
