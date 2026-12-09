'use client';

import { Separator as Primitive } from '@base-ui/react/separator';
import type { ComponentProps } from 'react';

import { cn } from './cn';

export function Separator({
  className,
  orientation = 'horizontal',
  ...props
}: ComponentProps<typeof Primitive>) {
  return (
    <Primitive
      orientation={orientation}
      className={cn(
        'relative shrink-0 before:absolute before:inset-0 before:rounded-full before:bg-border',
        orientation === 'horizontal' ? 'h-px w-full' : 'h-full w-px',
        className,
      )}
      {...props}
    />
  );
}
