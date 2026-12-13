import { Section } from '@/components/Layout';
import { CopySection } from './ReadingCopy';
import { ContactForm } from './ContactForm';
import type { NativeRouteProps } from './registry';

export default function ContactPage({content, config}: NativeRouteProps) {
  const email = config.contactEmail;
  return <main id="main-content">
    <Section id="support" className="contact-section" level={1} title={content.h1} lead={content.heroText}>
      {email ? <div className="support-email">
        <div><h2>Email support</h2><p>For billing questions, include the charge date and Stripe receipt reference.</p>
          <a className="site-button" href={`mailto:${email}`}>{email}</a>
        </div>
      </div> : <ContactForm />}
      <a href="/#song-remix">Back to the remixer</a>
    </Section>
    {content.sections.map(section => <CopySection key={section.id} section={section} />)}
  </main>;
}
