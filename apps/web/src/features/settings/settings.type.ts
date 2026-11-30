import type { IconSvgElement } from '@hugeicons/react';
import type { ReactNode } from 'react';

import type {
  AuthFormMode,
  AuthGoogleSignInState,
  AuthUser,
} from '#/features/auth/auth.type';
import type { ExportProgress } from '#/features/export/export.type';
import type { ImportProgress } from '#/features/import/import.type';

export const SETTINGS_TABS = [
  'general',
  'account',
  'tags',
  'data',
  'shortcuts',
  'feedback',
] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number];

export const SETTINGS_THEME_PREFERENCES = ['light', 'dark', 'system'] as const;

export type SettingsThemePreference =
  (typeof SETTINGS_THEME_PREFERENCES)[number];

export type SettingsResolvedTheme = Exclude<SettingsThemePreference, 'system'>;

export type SettingsThemeBrowser = {
  window: Pick<Window, 'localStorage' | 'matchMedia' | 'addEventListener'>;
  root: Pick<HTMLElement, 'classList'>;
};

export type SettingsThemeStore = {
  getSnapshot: () => SettingsThemePreference;
  subscribe: (listener: () => void) => () => void;
  setPreference: (preference: SettingsThemePreference) => void;
};

export type SettingsThemeOption = {
  value: SettingsThemePreference;
  label: string;
  icon: IconSvgElement;
};

export type SettingsSearch = {
  tab: SettingsTab | null;
  authMode: AuthFormMode;
  token?: string;
  verified: boolean;
  error?: string;
};

export type SettingsDialogProps = {
  authUser: AuthUser | null;
};

export type SettingsSwitchRowProps = {
  id: string;
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
};

export type SettingsChoiceOption<T extends string> = {
  value: T;
  label: string;
};

export type SettingsChoiceRowProps<T extends string> = {
  id: string;
  label: string;
  value: T;
  options: readonly SettingsChoiceOption<T>[];
  onChange: (value: T) => void;
};

export type SettingsAccountTabProps = {
  authUser: AuthUser | null;
  search: SettingsSearch;
  onAuthModeChange: (mode: AuthFormMode) => void;
};

export type SettingsAccountNameProps = {
  name: string;
};

export type SettingsFeedbackTabProps = {
  authUser: AuthUser | null;
};

export type SettingsAuthFormProps = {
  mode: AuthFormMode;
  token?: string;
  verified: boolean;
  linkError?: string;
  onModeChange: (mode: AuthFormMode) => void;
};

export type SettingsGoogleSignInProps = {
  google: AuthGoogleSignInState;
  linkError?: string;
  showEmailDivider: boolean;
  disabled?: boolean;
};

export type SettingsSidebarProps = {
  authUser: AuthUser | null;
  tabs: readonly SettingsTab[];
  activeTab: SettingsTab;
  onSelectTab: (tab: SettingsTab) => void;
  onSignIn: () => void;
};

export type SettingsSidebarTabsProps = Pick<
  SettingsSidebarProps,
  'tabs' | 'activeTab' | 'onSelectTab'
>;

export type SettingsSidebarActionProps = Pick<
  SettingsSidebarProps,
  'authUser' | 'onSignIn'
>;

export type SettingsAuthFieldsProps = {
  mode: AuthFormMode;
  email: string;
  pending: boolean;
  onEmailChange: (value: string) => void;
};

export type SettingsAuthFieldProps = {
  id: string;
  label: string;
  children: ReactNode;
};

export type SettingsAuthModeLinksProps = {
  mode: AuthFormMode;
  onModeChange: (mode: AuthFormMode) => void;
};

export type SettingsProgressProps = {
  /** Read by screen readers as the bar's name. */
  name: string;
  label: string;
  progress: ExportProgress | ImportProgress;
};

export type SettingsStoragePart = {
  kind: 'videos' | 'images' | 'other';
  label: string;
  bytes: number;
};

export type SettingsStorageBreakdown = {
  total: number;
  /** Null when the browser gives no limit. */
  quota: number | null;
  parts: SettingsStoragePart[];
};

export type SettingsStorageSectionProps = {
  breakdown: SettingsStorageBreakdown;
};

export type SettingsBackupSectionProps = {
  /** Missing while the library is still loading. */
  summary?: string;
  canExport: boolean;
  exporting: boolean;
  importing: boolean;
  exportProgress: ExportProgress | null;
  importProgress: ImportProgress | null;
  onExport: () => void;
  onImport: (files: File[]) => void;
};

/** Where a dragged tag lands in Settings → Tags: a group (null is No group), or the new-group box. */
export type SettingsTagDropTarget =
  { group: string | null } | { isNewGroup: true };
