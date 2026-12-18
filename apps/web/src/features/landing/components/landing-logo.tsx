import { cn } from '@repo/ui/cn';

import type { LandingClassNameProps } from '#/features/landing/landing.type';

/** The Focus Frame mark: the only place the hairline-to-heavy frame is used. */
export function LandingLogo({ className }: LandingClassNameProps) {
  return (
    <svg
      viewBox="48 48 160 160"
      aria-hidden
      className={cn('size-3.5 fill-current', className)}
    >
      <path
        fillRule="evenodd"
        d="M88 48H168A40 40 0 0 1 208 88V168A40 40 0 0 1 168 208H88A40 40 0 0 1 48 168V88A40 40 0 0 1 88 48Z M88 52H156A34 34 0 0 1 190 86V154A34 34 0 0 1 156 188H88A36 36 0 0 1 52 152V88A36 36 0 0 1 88 52Z"
      />
    </svg>
  );
}
