import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { AuthUser } from '#/features/auth/auth.type';

import { SettingsFeedbackTab } from './settings-feedback-tab';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('feedback.spec.md: Settings, Feedback', () => {
  it('shows an Email field, a Message box and Send feedback, with no intro text', () => {
    renderTab();

    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Message')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Send feedback' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('paragraph')).not.toBeInTheDocument();
  });

  it('keeps Send off while either field is empty or only spaces', async () => {
    const user = userEvent.setup();
    renderTab();
    const send = screen.getByRole('button', { name: 'Send feedback' });

    expect(send).toBeDisabled();
    await user.type(screen.getByLabelText('Message'), '   ');
    await user.type(screen.getByLabelText('Email'), 'me@example.com');
    expect(send).toBeDisabled();
    await user.type(screen.getByLabelText('Message'), 'Hi');
    expect(send).toBeEnabled();
    await user.clear(screen.getByLabelText('Email'));
    await user.type(screen.getByLabelText('Email'), '  ');
    expect(send).toBeDisabled();
  });

  it('allows a message of up to 2000 characters', () => {
    renderTab();

    expect(screen.getByLabelText('Message')).toHaveAttribute(
      'maxlength',
      '2000',
    );
  });

  it('makes a new line on Enter and sends on Cmd+Enter or Ctrl+Enter', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 201 }));
    const user = userEvent.setup();
    renderTab();
    const message = screen.getByLabelText('Message');

    await user.type(screen.getByLabelText('Email'), 'me@example.com');
    await user.type(message, 'one{Enter}two');
    expect(message).toHaveValue('one\ntwo');
    expect(fetchMock).not.toHaveBeenCalled();

    await user.type(message, '{Meta>}{Enter}{/Meta}');
    expect(await screen.findByRole('status')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Send more' }));
    await user.type(screen.getByLabelText('Message'), 'three');
    await user.type(
      screen.getByLabelText('Message'),
      '{Control>}{Enter}{/Control}',
    );
    expect(await screen.findByRole('status')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('fills in the email of a signed-in user, who can change it', async () => {
    const user = userEvent.setup();
    renderTab(buildUser({ email: 'kun@example.com' }));
    const email = screen.getByLabelText('Email');

    expect(email).toHaveValue('kun@example.com');
    await user.clear(email);
    await user.type(email, 'other@example.com');
    expect(email).toHaveValue('other@example.com');
  });

  it('locks the form and says "Sending…" while sending', async () => {
    let reply: (response: Response) => void = () => {};
    fetchMock.mockReturnValue(
      new Promise((resolve) => {
        reply = resolve;
      }),
    );
    const user = userEvent.setup();
    renderTab();

    await fillAndSend(user, 'me@example.com', 'Love it');

    const sending = await screen.findByRole('button', { name: 'Sending…' });
    expect(sending).toBeDisabled();
    expect(screen.getByLabelText('Email')).toBeDisabled();
    expect(screen.getByLabelText('Message')).toBeDisabled();
    reply(new Response(null, { status: 201 }));
    expect(await screen.findByRole('status')).toBeInTheDocument();
  });

  it('sends the trimmed message and email to the API', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 201 }));
    const user = userEvent.setup();
    renderTab();

    await fillAndSend(user, ' me@example.com ', '  Love it  ');

    await screen.findByRole('status');
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/api\/v1\/feedback$/);
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body))).toEqual({
      message: 'Love it',
      email: 'me@example.com',
    });
  });

  it('replaces the form with thanks and a Send more button that brings back an empty form', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 201 }));
    const user = userEvent.setup();
    renderTab();

    await fillAndSend(user, 'me@example.com', 'Love it');

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Thanks! Your feedback was sent.',
    );
    expect(screen.queryByLabelText('Message')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send more' }));
    expect(screen.getByLabelText('Message')).toHaveValue('');
  });

  it.each([
    {
      reason: 'the server cannot be reached',
      reply: () => Promise.reject(new TypeError('Failed to fetch')),
      text: 'Could not reach the Mado server. Check your internet and try again.',
    },
    {
      reason: 'too many messages',
      reply: () => Promise.resolve(errorReply(429, 'rate-limited')),
      text: 'You sent a lot of messages. Please try again in an hour.',
    },
    {
      reason: 'a bad email',
      reply: () => Promise.resolve(errorReply(400, 'invalid-feedback')),
      text: 'Check the message and the email, then try again.',
    },
    {
      reason: 'a general failure',
      reply: () => Promise.resolve(errorReply(500, 'internal')),
      text: 'Could not send your feedback. Please try again.',
    },
  ])(
    'keeps the message and shows the reason under the form when $reason',
    async ({ reply, text }) => {
      fetchMock.mockImplementation(reply);
      const user = userEvent.setup();
      renderTab();

      await fillAndSend(user, 'me@example.com', 'Love it');

      expect(await screen.findByRole('alert')).toHaveTextContent(text);
      expect(screen.getByLabelText('Message')).toHaveValue('Love it');
    },
  );
});

// *** renderTab ***
function renderTab(authUser: AuthUser | null = null) {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <SettingsFeedbackTab authUser={authUser} />
    </QueryClientProvider>,
  );
}

// *** fillAndSend ***
async function fillAndSend(
  user: ReturnType<typeof userEvent.setup>,
  email: string,
  message: string,
) {
  await user.type(screen.getByLabelText('Email'), email);
  await user.type(screen.getByLabelText('Message'), message);
  await user.click(screen.getByRole('button', { name: 'Send feedback' }));
}

// *** errorReply ***
function errorReply(status: number, error: string) {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

// *** buildUser ***
function buildUser(overrides: Partial<AuthUser>): AuthUser {
  return {
    id: 'u1',
    name: 'Kun',
    email: 'k@example.com',
    plan: 'free',
    ...overrides,
  };
}
