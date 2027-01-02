import c from "../_company/page.module.css";
import { Section } from "../_shell/section";
import { Contents } from "./contents";
import s from "./reading.module.css";

/** A page to read (docs/design/website/company/, terms-* and privacy-*): its contents beside it, above it or in a sheet, and
 * the section you're in lit. The words are the page's own: only how they read is here. */
export function Reading({ title, updated, intro, sections }: { title: string; updated: string; intro: React.ReactNode; sections: readonly { id: string; title: string; body: React.ReactNode }[] }) {
  return (
    <Section tone="ww" className={c.page}>
      <h1>{title}</h1>
      <p className={s.updated}>Last updated {updated}</p>
      <div className={s.reading}>
        <Contents title={title} sections={sections.map(({ id, title }) => ({ id, title }))} />
        <article className={s.read}>
          <p>{intro}</p>
          {sections.map(({ id, title, body }) => (
            <section key={id} id={id}>
              <h2>{title}</h2>
              {body}
            </section>
          ))}
        </article>
      </div>
    </Section>
  );
}
