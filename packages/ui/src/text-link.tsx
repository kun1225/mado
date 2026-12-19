import { useRender } from '@base-ui/react/use-render';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from './cn';

const textLinkVariants = cva(
  'rounded-xs transition-colors duration-150 ease-out outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fg/40',
  {
    variants: {
      tone: {
        default: '',
        muted: 'text-muted-fg hover:text-fg',
      },
      underline: {
        always: 'underline underline-offset-4',
        subtle:
          'underline decoration-muted-fg underline-offset-4 hover:decoration-fg',
        hover: 'underline-offset-4 hover:underline',
        none: '',
      },
      size: {
        inherit: '',
        sm: 't-b-4',
      },
    },
    defaultVariants: {
      tone: 'default',
      underline: 'always',
      size: 'inherit',
    },
  },
);

/** Text that links or acts inside a line. Pass `render={<button type="button" />}` for an action. */
function TextLink({
  className,
  tone,
  underline,
  size,
  render,
  ...props
}: useRender.ComponentProps<'a'> & VariantProps<typeof textLinkVariants>) {
  return useRender({
    defaultTagName: 'a',
    render,
    props: {
      ...props,
      className: cn(textLinkVariants({ tone, underline, size, className })),
    },
  });
}

export { TextLink };
