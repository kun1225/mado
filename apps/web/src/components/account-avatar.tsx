import { useState } from 'react';

import { cn } from '@repo/ui/cn';

import type { AuthUser } from '#/features/auth/auth.type';

// The picture is decoration: every place that shows it also names the user.
export function AccountAvatar({
  user,
  className,
}: {
  user: AuthUser;
  className?: string;
}) {
  // A picture link can expire or be blocked, and a broken image looks worse than a letter.
  const [failed, setFailed] = useState(false);
  const base = cn('size-6 shrink-0 rounded-full', className);

  if (user.image && !failed) {
    return (
      <img
        src={user.image}
        alt={user.name}
        // Google refuses some avatar requests that carry a Referer.
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        // A server-rendered image can fail before React hydrates, and then onError never fires.
        ref={(image) => {
          if (image?.complete && image.naturalWidth === 0) setFailed(true);
        }}
        className={cn(base, 'object-cover')}
      />
    );
  }

  return (
    <span
      aria-hidden
      className={cn(
        base,
        'flex items-center justify-center bg-muted t-b-4 font-medium text-fg',
      )}
    >
      {initialOf(user)}
    </span>
  );
}

// *** initialOf ***
function initialOf(user: AuthUser) {
  return (user.name.trim() || user.email).charAt(0).toUpperCase();
}
