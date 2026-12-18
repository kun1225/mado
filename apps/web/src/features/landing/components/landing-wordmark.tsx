import { Link } from '@tanstack/react-router';

import { LandingLogo } from './landing-logo';

/** The logo and the name, linking home. */
export function LandingWordmark() {
  return (
    <Link to="/" className="flex items-center gap-2 t-h-7">
      <LandingLogo />
      <span className="font-accent">Mado</span>
    </Link>
  );
}
