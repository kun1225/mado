import { useState } from 'react';
import type { FormEvent } from 'react';

import { Button } from '@repo/ui/button';
import { Input } from '@repo/ui/input';

import { AUTH_NAME_MAX_LENGTH } from '#/features/auth/auth.actions';
import { useRenameAccount } from '#/features/auth/auth.hooks';
import { AccountAvatar } from '#/features/auth/components/account-avatar';
import type {
  SettingsAccountNameProps,
  SettingsAccountTabProps,
} from '#/features/settings/settings.type';

import { SettingsAuthForm } from './settings-auth-form';
import { SettingsGuestLibrary } from './settings-guest-library';

const NAME_FIELD_ID = 'settings-account-name';

export function SettingsAccountTab({
  authUser,
  search,
  onAuthModeChange,
}: SettingsAccountTabProps) {
  if (authUser) {
    return (
      <div className="space-y-4">
        <AccountAvatar user={authUser} className="size-12 t-b-2" />
        <SettingsAccountName name={authUser.name} />
        <dl className="t-b-3">
          <div className="space-y-1">
            <dt className="text-muted-fg">Email</dt>
            <dd className="break-all">{authUser.email}</dd>
          </div>
        </dl>
        <SettingsGuestLibrary />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <p className="t-b-3 text-muted-fg">
        You are using Mado as a guest. Your saves only stay on this device.
      </p>
      <SettingsAuthForm
        mode={search.authMode}
        token={search.token}
        verified={search.verified}
        linkError={search.error}
        onModeChange={onAuthModeChange}
      />
    </div>
  );
}

// *** SettingsAccountName ***
// Save shows only after an edit, so the tab still reads as a profile, not a form.
function SettingsAccountName({ name }: SettingsAccountNameProps) {
  const [draft, setDraft] = useState(name);
  const rename = useRenameAccount();
  const changed = draft.trim() !== name;

  // *** handleSubmit ***
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!changed || rename.isPending) return;
    rename.mutate(draft, { onSuccess: (saved) => setDraft(saved) });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-1.5">
      <label htmlFor={NAME_FIELD_ID} className="t-b-3 text-muted-fg">
        Name
      </label>
      <div className="flex gap-2">
        <Input
          id={NAME_FIELD_ID}
          autoComplete="name"
          required
          maxLength={AUTH_NAME_MAX_LENGTH}
          value={draft}
          disabled={rename.isPending}
          onChange={(event) => {
            setDraft(event.target.value);
            rename.reset();
          }}
          className="h-11"
        />
        {changed && (
          <Button type="submit" disabled={rename.isPending} className="h-11">
            {rename.isPending ? 'Saving…' : 'Save'}
          </Button>
        )}
      </div>
      {rename.error && (
        <p role="alert" className="t-b-4 text-danger">
          {rename.error.message}
        </p>
      )}
      {rename.isSuccess && (
        <p role="status" className="t-b-4 text-muted-fg">
          Name saved.
        </p>
      )}
    </form>
  );
}
