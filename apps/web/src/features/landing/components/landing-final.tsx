import { Reveal, RevealText } from '#/components/reveal';
import { LANDING_H2 } from '#/features/landing/landing-style';

import { LandingAccent } from './landing-accent';
import { LandingLogo } from './landing-logo';
import { LandingTryMado } from './landing-try-mado';

export function LandingNoAccount() {
  return (
    <section className="flex flex-col items-center px-edge py-section text-center">
      <RevealText as="h2" className="t-h-1 text-balance">
        No sign-up. No login.
        <br />
        <LandingAccent>Just start.</LandingAccent>
      </RevealText>
      <RevealText delay={200} className="mt-4 t-b-1 text-muted-fg">
        Open Mado and drop in your first save.
      </RevealText>
      <Reveal delay={400} className="mt-8">
        <LandingTryMado />
      </Reveal>
    </section>
  );
}

export function LandingFinal() {
  return (
    <section className="flex flex-col items-center px-edge py-section text-center">
      <Reveal className="flex items-center gap-3">
        <LandingLogo className="size-10" />
        <span className="t-h-4 font-accent">Mado</span>
      </Reveal>
      <RevealText as="h2" delay={100} className={`mt-8 ${LANDING_H2}`}>
        Start your library <LandingAccent>today</LandingAccent>.
      </RevealText>
      <RevealText delay={300} className="mt-4 t-b-1 text-muted-fg">
        Free. No account. Your files stay with you.
      </RevealText>
      <Reveal delay={500} className="mt-8">
        <LandingTryMado />
      </Reveal>
    </section>
  );
}
