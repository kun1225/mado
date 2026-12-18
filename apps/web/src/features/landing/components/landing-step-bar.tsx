import { motion, useTransform } from 'motion/react';

import type { LandingStepBarProps } from '#/features/landing/landing.type';
import { stepProgress } from '#/features/landing/landing-motion';

/** A thin bar that fills with one of `count` equal parts of the scroll, so readers see where they are. */
export function LandingStepBar({
  index,
  count,
  progress,
}: LandingStepBarProps) {
  const fill = useTransform(progress, (value) =>
    stepProgress(value, count, index),
  );

  return (
    <span className="h-0.5 flex-1 overflow-hidden rounded-full bg-border">
      <motion.span
        style={{ scaleX: fill }}
        className="block size-full origin-left bg-fg"
      />
    </span>
  );
}
