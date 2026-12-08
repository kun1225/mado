import { createFileRoute } from '@tanstack/react-router';

import { TagCanvas } from '#/features/canvas/components/tag-canvas';

export const Route = createFileRoute('/(app)/library/canvas')({
  component: TagCanvas,
});
