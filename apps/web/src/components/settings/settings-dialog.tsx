import { useRef, useState } from 'react';
import {
  Cancel01Icon,
  Database01Icon,
  KeyboardIcon,
  MessageEdit01Icon,
  PreferenceHorizontalIcon,
  Tag01Icon,
  UserCircleIcon,
} from '@hugeicons/core-free-icons';
import type { IconSvgElement } from '@hugeicons/react';
import { HugeiconsIcon } from '@hugeicons/react';

import { Button } from '@repo/ui/button';
import { useClipHighlight } from '@repo/ui/clip-highlight';
import { cn } from '@repo/ui/cn';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from '@repo/ui/dialog';

import { useSignOut } from '#/features/auth/auth-hooks';
import type {
  SettingsDialogProps,
  SettingsSidebarActionProps,
  SettingsSidebarProps,
  SettingsSidebarTabsProps,
  SettingsTab,
} from '#/features/settings/settings.type';
import { useSettingsSearch } from '#/features/settings/settings-panel-hooks';
import { shownSettingsSearch } from '#/features/settings/settings-search';
import { visibleSettingsTabs } from '#/features/settings/settings-tabs';
import { useShortcuts } from '#/features/shortcuts/shortcuts-hooks';

import { SettingsAccountTab } from './settings-account-tab';
import { SettingsDataTab } from './settings-data-tab';
import { SettingsFeedbackTab } from './settings-feedback-tab';
import { SettingsGeneralTab } from './settings-general-tab';
import { SettingsShortcutsTab } from './settings-shortcuts-tab';
import { SettingsTagsTab } from './settings-tags-tab';

const EMAIL_FIELD_ID = 'settings-auth-email';
const GOOGLE_BUTTON_ID = 'settings-auth-google';

// The active layer copies the tab list, so both must share one layout.
const TAB_LIST_CLASS = 'flex items-center gap-0.5 sm:flex-col sm:items-stretch';
const TAB_CLASS =
  'flex h-9.5 items-center gap-2 rounded-md px-2.5 t-l-2 sm:px-4';
// Phones show icons only, so six tabs and the sign-in action fit in one row. The header names the tab.
const TAB_LABEL_CLASS = 'max-sm:sr-only';
const FULL_WIDTH_TABS: readonly SettingsTab[] = ['general', 'tags'];

const SETTINGS_TAB_ITEMS: readonly {
  tab: SettingsTab;
  label: string;
  icon: IconSvgElement;
}[] = [
  { tab: 'general', label: 'General', icon: PreferenceHorizontalIcon },
  { tab: 'account', label: 'Account', icon: UserCircleIcon },
  { tab: 'tags', label: 'Tags', icon: Tag01Icon },
  { tab: 'data', label: 'Data', icon: Database01Icon },
  { tab: 'shortcuts', label: 'Shortcuts', icon: KeyboardIcon },
  { tab: 'feedback', label: 'Feedback', icon: MessageEdit01Icon },
];

export function SettingsDialog({ authUser }: SettingsDialogProps) {
  const {
    search: urlSearch,
    open: openSettings,
    close,
    selectTab,
    setAuthMode,
  } = useSettingsSearch();
  // Closing drops the params before the fade-out ends, so the panel keeps drawing the last open tab.
  const [search, setSearch] = useState(urlSearch);
  const shown = shownSettingsSearch(urlSearch, search);
  if (shown !== search) setSearch(shown);
  useShortcuts({ 'show-shortcuts': () => openSettings('shortcuts') });
  const tabs = visibleSettingsTabs(authUser !== null);
  // A link can still name a hidden tab, so it falls back to General.
  const activeTab =
    search.tab && tabs.includes(search.tab) ? search.tab : 'general';
  const activeLabel = SETTINGS_TAB_ITEMS.find(
    (item) => item.tab === activeTab,
  )?.label;

  return (
    <Dialog
      open={urlSearch.tab !== null}
      onOpenChange={(open) => !open && close()}
    >
      <DialogContent
        className="flex items-stretch justify-center data-closed:zoom-out-95 data-open:zoom-in-95 sm:items-center sm:p-4"
        onBackdropClick={close}
      >
        <div className="pointer-events-auto flex h-full w-full flex-col overflow-hidden bg-bg text-fg shadow-xl sm:h-[min(36rem,100%)] sm:max-w-3xl sm:flex-row sm:rounded-xl">
          <SettingsSidebar
            authUser={authUser}
            tabs={tabs}
            activeTab={activeTab}
            onSelectTab={selectTab}
            onSignIn={() => setAuthMode('sign-in')}
          />
          <section className="flex min-h-0 flex-1 flex-col">
            <header className="flex h-14 shrink-0 items-center justify-between px-6">
              <DialogTitle>{activeLabel}</DialogTitle>
              <DialogClose
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Close settings"
                    className="text-muted-fg hover:text-fg"
                  />
                }
              >
                <HugeiconsIcon
                  icon={Cancel01Icon}
                  size={18}
                  strokeWidth={1.5}
                />
              </DialogClose>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-8">
              {/* General and Tags pin their switches to the right edge; the other tabs hold forms that read better narrow. */}
              <div
                className={cn(
                  !FULL_WIDTH_TABS.includes(activeTab) && 'max-w-sm',
                )}
              >
                {activeTab === 'general' && <SettingsGeneralTab />}
                {activeTab === 'account' && (
                  <SettingsAccountTab
                    authUser={authUser}
                    search={search}
                    onAuthModeChange={setAuthMode}
                  />
                )}
                {activeTab === 'tags' && <SettingsTagsTab />}
                {activeTab === 'data' && <SettingsDataTab />}
                {activeTab === 'shortcuts' && <SettingsShortcutsTab />}
                {activeTab === 'feedback' && (
                  <SettingsFeedbackTab authUser={authUser} />
                )}
              </div>
            </div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}

// *** SettingsSidebar ***
// Tabs are places and sign in/out is an action, so the action sits apart at the bottom.
function SettingsSidebar({
  authUser,
  tabs,
  activeTab,
  onSelectTab,
  onSignIn,
}: SettingsSidebarProps) {
  return (
    <nav
      aria-label="Settings"
      className="flex shrink-0 items-center gap-2 border-b border-border p-3 sm:w-52 sm:flex-col sm:items-stretch sm:border-r sm:border-b-0"
    >
      <p className="hidden px-3 pt-2 pb-3 t-b-4 text-muted-fg sm:block">
        Settings
      </p>
      <SettingsSidebarTabs
        tabs={tabs}
        activeTab={activeTab}
        onSelectTab={onSelectTab}
      />
      {/* With the account tab hidden, a guest has nowhere to sign in. */}
      {(authUser || tabs.includes('account')) && (
        <div className="ml-auto sm:mt-auto sm:ml-0">
          <SettingsSidebarAction authUser={authUser} onSignIn={onSignIn} />
        </div>
      )}
    </nav>
  );
}

// *** SettingsSidebarTabs ***
// Hover and active are separate clipped layers so each can slide between tabs on its own.
function SettingsSidebarTabs({
  tabs,
  activeTab,
  onSelectTab,
}: SettingsSidebarTabsProps) {
  const items = SETTINGS_TAB_ITEMS.filter((item) => tabs.includes(item.tab));
  const hoverLayerRef = useRef<HTMLDivElement>(null);
  const activeLayerRef = useRef<HTMLDivElement>(null);
  // Never cleared, so the hover layer fades out in place instead of vanishing.
  const [hoveredTab, setHoveredTab] = useState<SettingsTab | null>(null);
  useClipHighlight(
    hoverLayerRef,
    hoveredTab && `[data-settings-tab="${hoveredTab}"]`,
  );
  useClipHighlight(activeLayerRef, `[data-settings-tab="${activeTab}"]`);

  return (
    <div className={cn('group relative', TAB_LIST_CLASS)}>
      <div
        ref={hoverLayerRef}
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-muted/40 opacity-0 transition-opacity duration-200 ease-in-out group-hover:opacity-100"
      />
      {items.map((item) => (
        <button
          key={item.tab}
          type="button"
          data-settings-tab={item.tab}
          aria-current={item.tab === activeTab ? 'page' : undefined}
          onClick={() => onSelectTab(item.tab)}
          onPointerEnter={(event) => {
            // Touch has no hover; a tap would leave the layer stuck.
            if (event.pointerType === 'mouse') setHoveredTab(item.tab);
          }}
          className={cn(
            TAB_CLASS,
            'relative text-muted-fg transition-colors outline-none hover:text-fg focus-visible:ring-3 focus-visible:ring-ring/50',
          )}
        >
          <HugeiconsIcon icon={item.icon} size={18} strokeWidth={1.5} />
          <span className={TAB_LABEL_CLASS}>{item.label}</span>
        </button>
      ))}
      {/* The labels are drawn twice so the clip also darkens the text as it slides, like LiquidTabs. */}
      <div
        ref={activeLayerRef}
        aria-hidden
        className={cn(
          'pointer-events-none absolute inset-0 bg-muted text-fg',
          TAB_LIST_CLASS,
        )}
      >
        {items.map((item) => (
          <span key={item.tab} className={TAB_CLASS}>
            <HugeiconsIcon icon={item.icon} size={18} strokeWidth={1.5} />
            <span className={TAB_LABEL_CLASS}>{item.label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

// *** SettingsSidebarAction ***
function SettingsSidebarAction({
  authUser,
  onSignIn,
}: SettingsSidebarActionProps) {
  const { signOut, pending, error } = useSignOut();

  if (!authUser) {
    return (
      <Button
        variant="ghost"
        className="w-full justify-start"
        onClick={() => {
          onSignIn();
          // The reset form has no email field until the sign-in form renders,
          // and with email paused the Google button is the only control.
          requestAnimationFrame(() =>
            (
              document.getElementById(EMAIL_FIELD_ID) ??
              document.getElementById(GOOGLE_BUTTON_ID)
            )?.focus(),
          );
        }}
      >
        Sign in
      </Button>
    );
  }

  return (
    <div className="space-y-1">
      <Button
        variant="ghost"
        disabled={pending}
        onClick={() => void signOut()}
        className="w-full justify-start text-danger hover:text-danger"
      >
        {pending ? 'Signing out…' : 'Sign out'}
      </Button>
      {error && (
        <p role="alert" className="px-3 t-b-4 text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
