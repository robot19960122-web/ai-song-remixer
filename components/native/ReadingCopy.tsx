import { Section } from '@/components/Layout';
import type { PageSection } from '@/lib/content';

export function InlineCopy({ text }: { text: string }) {
  return <>{text.split(/(\[[^\]]+\]\((?:\/[^)\s]*|https:\/\/[^)\s]+|mailto:[^)\s]+)\))/g).map((part, i) => {
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    return link ? <a key={i} href={link[2]}>{link[1]}</a> : part;
  })}</>;
}

export function CopySection({ section }: { section: PageSection }) {
  return <Section id={section.id} title={section.title}>
    {section.body.split(/\n\n+/).filter(Boolean).map((text, i) => <p key={i}><InlineCopy text={text} /></p>)}
    {section.items?.map(item => <p key={item.title}><strong>{item.title}</strong><br /><InlineCopy text={item.body} /></p>)}
    {section.steps?.length ? <ol>{section.steps.map(step => <li key={step.title}><strong>{step.title}</strong><br /><InlineCopy text={step.body} /></li>)}</ol> : null}
    {section.table ? <div className="table-scroll"><table><caption>{section.table.caption}</caption><thead><tr>{section.table.columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead><tbody>{section.table.rows.map((row, i) => <tr key={i}>{row.cells.map((cell, j) => <td key={j}><InlineCopy text={cell} /></td>)}</tr>)}</tbody></table>{section.table.lastCheckedAt ? <time dateTime={section.table.lastCheckedAt}>{section.table.lastCheckedAt}</time> : null}</div> : null}
  </Section>;
}
