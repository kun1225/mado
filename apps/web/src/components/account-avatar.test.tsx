import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import type { AuthUser } from '#/features/auth/auth.type';

import { AccountAvatar } from './account-avatar';

function render(overrides: Partial<AuthUser>) {
  const user: AuthUser = {
    id: 'u1',
    name: 'Kun',
    email: 'k@example.com',
    plan: 'free',
    ...overrides,
  };
  return renderToStaticMarkup(<AccountAvatar user={user} />);
}

describe('AccountAvatar', () => {
  it('shows the account picture without sending the page address', () => {
    const html = render({ image: 'https://example.com/me.png' });

    expect(html).toContain('src="https://example.com/me.png"');
    expect(html).toContain('referrerPolicy="no-referrer"');
  });

  it('shows the first letter of the name when there is no picture', () => {
    const html = render({ image: null, name: 'kun' });

    expect(html).not.toContain('<img');
    expect(html).toContain('>K<');
  });

  it('falls back to the email when the name is blank', () => {
    expect(render({ name: '  ', email: 'zed@example.com' })).toContain('>Z<');
  });
});
