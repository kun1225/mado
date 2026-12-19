import { Link } from '@tanstack/react-router';

import { TextLink } from '@repo/ui/text-link';

import { LANDING_SITE_ORIGIN } from '#/features/landing/landing-content';
import type {
  LegalPageClauseProps,
  LegalPageProps,
} from '#/features/legal/legal.type';

export const LEGAL_CONTACT_EMAIL = 'the.kunyang@gmail.com';

// The site may be reached on other hosts, such as a workers.dev preview. Point search engines at one.
export function buildLegalHead(
  title: string,
  description: string,
  path: string,
) {
  return {
    meta: [
      { title: `${title} — Mado` },
      { name: 'description', content: description },
    ],
    links: [{ rel: 'canonical', href: `${LANDING_SITE_ORIGIN}${path}` }],
  };
}

export function LegalPage({ title, updatedAt, children }: LegalPageProps) {
  return (
    <div className="min-h-svh px-edge">
      <header className="mx-auto flex max-w-2xl items-center justify-between py-6">
        <Link to="/" className={`t-h-8 ${LINK_CLASS}`}>
          Mado
        </Link>
        <LegalNav />
      </header>
      <main className="mx-auto max-w-2xl pt-10 pb-24">
        <h1 className="t-h-5">{title}</h1>
        <p className="mt-2 t-b-3 text-muted-fg">Last updated {updatedAt}</p>
        <div className="mt-10 flex flex-col gap-10">{children}</div>
      </main>
    </div>
  );
}

// *** LegalNav ***
function LegalNav() {
  return (
    <nav aria-label="Legal" className="flex gap-6 t-b-3">
      <Link
        to="/privacy"
        className={`text-muted-fg ${LINK_CLASS}`}
        activeProps={{ className: 'text-fg!' }}
      >
        Privacy
      </Link>
      <Link
        to="/terms"
        className={`text-muted-fg ${LINK_CLASS}`}
        activeProps={{ className: 'text-fg!' }}
      >
        Terms
      </Link>
    </nav>
  );
}

// *** LegalPageClause ***
export function LegalPageClause({ title, children }: LegalPageClauseProps) {
  return (
    <section>
      <h2 className="t-h-8">{title}</h2>
      <div className="mt-3 flex flex-col gap-3 t-b-2 text-pretty [&_li]:ml-5 [&_ul]:list-disc [&_ul]:space-y-2">
        {children}
      </div>
    </section>
  );
}

// *** LegalContactLink ***
export function LegalContactLink() {
  return (
    <TextLink href={`mailto:${LEGAL_CONTACT_EMAIL}`}>
      {LEGAL_CONTACT_EMAIL}
    </TextLink>
  );
}

const LINK_CLASS =
  'rounded-xs transition-colors duration-150 ease-out outline-none hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg/40';
