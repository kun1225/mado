import type { ReactNode } from 'react';

export type LegalPageProps = {
  title: string;
  updatedAt: string;
  children: ReactNode;
};

export type LegalSectionProps = {
  title: string;
  children: ReactNode;
};
