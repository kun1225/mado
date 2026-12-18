import type { LandingChildrenProps } from '#/features/landing/landing.type';

/** The one or two serif words a title may have. */
export function LandingAccent({ children }: LandingChildrenProps) {
  return (
    <em className="font-accent font-bold tracking-[-0.01em]">{children}</em>
  );
}
