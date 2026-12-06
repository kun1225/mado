import { createFileRoute } from '@tanstack/react-router';

import { LibraryView } from '#/routes/(app)/library/-components/library-view';

export const Route = createFileRoute('/(app)/library/')({
  component: LibraryView,
});
