import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from './cn';

// Why: the same border, focus and error look as Input, so a form reads as one set of fields.
const textareaVariants = cva(
  'w-full min-w-0 resize-none rounded-md border border-border bg-transparent px-2.5 py-2 text-fg transition-colors outline-none placeholder:text-muted-fg focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-danger aria-invalid:ring-1 aria-invalid:ring-danger/20',
  {
    variants: {
      size: {
        default: 't-b-2',
        compact: 't-b-2 md:t-b-3',
      },
      font: {
        sans: '',
        mono: 'font-mono',
      },
    },
    defaultVariants: {
      size: 'default',
      font: 'sans',
    },
  },
);

function Textarea({
  className,
  size,
  font,
  ...props
}: React.ComponentProps<'textarea'> & VariantProps<typeof textareaVariants>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(textareaVariants({ size, font, className }))}
      {...props}
    />
  );
}

export { Textarea };
