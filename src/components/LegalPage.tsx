import { Link } from "@tanstack/react-router";
import logo from "@/assets/logo.png";
import { DOCUMENTS } from "./LegalFooter";

export function LegalPage({ kind }: { kind: "privacy" | "terms" }) {
  const document = DOCUMENTS[kind];

  return (
    <main className="min-h-screen bg-paper text-ink">
      <header className="border-b border-ink/10">
        <div className="mx-auto flex max-w-[1800px] items-center px-6 py-5">
          <Link to="/" aria-label="Dotis home" className="inline-block opacity-90 transition-opacity hover:opacity-60">
            <img src={logo} alt="Dotis" width={1038} height={357} className="h-9 w-auto md:h-11" />
          </Link>
        </div>
      </header>
      <article className="mx-auto max-w-3xl px-5 py-12 sm:px-8 sm:py-16">
        <span className="inline-block bg-tape px-4 py-1.5 font-stamp text-xs font-medium uppercase tracking-[0.2em]">
          Dotis legal
        </span>
        <h1 className="mt-6 font-display text-4xl leading-none sm:text-5xl">{document.title}</h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink/70">{document.description}</p>
        <div className="mt-9 grid gap-7 text-sm leading-7 text-ink/75 sm:text-base">
          {document.sections.map((section) => (
            <section key={section.heading}>
              <h2 className="font-stamp text-sm font-medium uppercase tracking-[0.14em] text-ink/60">
                {section.heading}
              </h2>
              <p className="mt-2">{section.body}</p>
            </section>
          ))}
        </div>
        <Link to="/" className="mt-10 inline-flex rounded-full border border-ink/20 px-5 py-3 text-sm font-semibold transition hover:border-ink hover:bg-ink hover:text-paper">
          Back to Dotis
        </Link>
      </article>
    </main>
  );
}
