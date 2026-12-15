import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { betterAuth } from 'better-auth';
import { APIError } from 'better-auth/api';
import nodemailer from 'nodemailer';
import { z } from 'zod';

import { readFlags } from '../flags/flags.js';
import type { ApiFlags } from '../flags/flags.type.js';
import { toLoggable } from '../log-error.js';

import * as schema from './auth.model.js';
import type { AuthConfig, AuthDependencies } from './auth.type.js';

// emailAndPassword.enabled does not block these, and each one can send an email.
const EMAIL_ONLY_PATHS = [
  '/request-password-reset',
  '/reset-password',
  '/send-verification-email',
  '/verify-email',
];
const USER_NAME_MAX_LENGTH = 100;
const userNameSchema = z.string().trim().min(1).max(USER_NAME_MAX_LENGTH);

export function createAuth({ database, config, mailer }: AuthDependencies) {
  const transport =
    mailer ??
    nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      ...(config.smtp.user && {
        auth: { user: config.smtp.user, pass: config.smtp.password },
      }),
    });

  return betterAuth({
    appName: 'Mado',
    secret: config.secret,
    baseURL: config.baseUrl,
    trustedOrigins: [config.webOrigin],
    disabledPaths: config.emailPassword ? [] : EMAIL_ONLY_PATHS,
    // The default logger would print session tokens when a query fails.
    logger: {
      log: (level, ...details) =>
        console[level]('[Better Auth]', ...details.map(toLoggable)),
    },
    onAPIError: { errorURL: `${config.webOrigin}/library?settings=account` },
    database: drizzleAdapter(database, {
      provider: 'pg',
      schema,
      transaction: true,
    }),
    emailAndPassword: {
      enabled: config.emailPassword,
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: 12,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: 1800,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, url }) =>
        sendAuthEmail(transport, {
          from: config.smtp.from,
          to: user.email,
          url,
          action: 'Reset your password',
        }),
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: false,
      autoSignInAfterVerification: false,
      expiresIn: 3600,
      sendVerificationEmail: ({ user, url }) =>
        sendAuthEmail(transport, {
          from: config.smtp.from,
          to: user.email,
          url,
          action: 'Verify your email',
        }),
    },
    // With no provider registered, Better Auth rejects Google sign-in itself.
    socialProviders: config.google
      ? {
          google: {
            clientId: config.google.clientId,
            clientSecret: config.google.clientSecret,
            prompt: 'select_account',
          },
        }
      : {},
    // Linking needs both emails verified, so nobody can take an account by
    // signing up with someone else's email first.
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: [],
        allowDifferentEmails: false,
        requireLocalEmailVerified: true,
      },
    },
    // `input: false` keeps the plan out of sign-up and update-user, so a user
    // cannot make themselves paid. It still comes back with the session.
    user: {
      additionalFields: {
        plan: { type: 'string', defaultValue: 'free', input: false },
      },
    },
    // Better Auth saves any name a user sends, so the settings rename is checked here.
    databaseHooks: {
      user: {
        update: { before: async (data) => ({ data: checkUserName(data) }) },
      },
    },
    session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
    rateLimit: {
      enabled: true,
      storage: 'database',
      window: 60,
      max: 60,
      customRules: {
        '/sign-in/email': { window: 60, max: 5 },
        '/sign-up/email': { window: 60, max: 5 },
        '/request-password-reset': { window: 60, max: 3 },
        '/send-verification-email': { window: 60, max: 3 },
        '/sign-in/social': { window: 60, max: 10 },
        // Every page load reads the session. Counting it cost two database
        // round trips each time, and a guessed session token is not a risk.
        '/get-session': false,
      },
    },
    advanced: {
      // One query for a session and its user instead of two. Every sync request
      // checks the session, and each query crosses to the database's region.
      database: { joins: true },
      useSecureCookies: config.production,
      disableOriginCheck: false,
      disableCSRFCheck: false,
      ipAddress: { ipAddressHeaders: ['x-mado-client-ip'] },
    },
  });
}

// *** checkUserName ***
function checkUserName<T extends { name?: unknown }>(data: T): T {
  if (data.name === undefined) return data;
  const name = userNameSchema.safeParse(data.name);
  if (!name.success)
    throw new APIError('BAD_REQUEST', {
      message: `Name must be 1 to ${USER_NAME_MAX_LENGTH} characters.`,
    });
  return { ...data, name: name.data };
}

// *** sendAuthEmail ***
async function sendAuthEmail(
  transport: NonNullable<AuthDependencies['mailer']>,
  email: { from: string; to: string; url: string; action: string },
) {
  await transport.sendMail({
    from: email.from,
    to: email.to,
    subject: `${email.action} — Mado`,
    text: `${email.action} by opening this link:\n\n${email.url}\n\nIf you did not request this, you can ignore this email.`,
  });
}

// *** readAuthConfig ***
export function readAuthConfig(
  env: NodeJS.ProcessEnv = process.env,
  flags: ApiFlags = readFlags(env),
): AuthConfig {
  const values = z
    .object({
      NODE_ENV: z
        .enum(['development', 'test', 'production'])
        .default('development'),
      DATABASE_URL: z.url().refine((value) => /^postgres(ql)?:/.test(value)),
      BETTER_AUTH_SECRET: z.string().min(32),
      BETTER_AUTH_URL: z.url(),
      WEB_ORIGIN: z.url(),
      SMTP_HOST: z.string().min(1),
      SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(1025),
      SMTP_SECURE: z.enum(['true', 'false']).default('false'),
      SMTP_USER: z.string().optional(),
      SMTP_PASSWORD: z.string().optional(),
      SMTP_FROM: z.email(),
      GOOGLE_CLIENT_ID: flags.authGoogle
        ? z.string().min(1)
        : z.string().optional(),
      GOOGLE_CLIENT_SECRET: flags.authGoogle
        ? z.string().min(1)
        : z.string().optional(),
    })
    .safeParse(env);

  if (!values.success) {
    const fields = values.error.issues
      .map((issue) => issue.path.join('.'))
      .join(', ');
    throw new Error(`Invalid auth configuration: ${fields}`);
  }

  const value = values.data;
  for (const name of ['BETTER_AUTH_URL', 'WEB_ORIGIN'] as const) {
    const url = new URL(value[name]);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.origin !== value[name]
    ) {
      throw new Error(
        `${name} must be an HTTP origin without a path or trailing slash.`,
      );
    }
    if (value.NODE_ENV === 'production' && url.protocol !== 'https:') {
      throw new Error(`${name} must use HTTPS in production.`);
    }
  }
  if (Boolean(value.SMTP_USER) !== Boolean(value.SMTP_PASSWORD)) {
    throw new Error('Set both SMTP_USER and SMTP_PASSWORD, or neither.');
  }

  return {
    databaseUrl: value.DATABASE_URL,
    secret: value.BETTER_AUTH_SECRET,
    baseUrl: value.BETTER_AUTH_URL,
    webOrigin: value.WEB_ORIGIN,
    production: value.NODE_ENV === 'production',
    smtp: {
      host: value.SMTP_HOST,
      port: value.SMTP_PORT,
      secure: value.SMTP_SECURE === 'true',
      user: value.SMTP_USER,
      password: value.SMTP_PASSWORD,
      from: value.SMTP_FROM,
    },
    google:
      flags.authGoogle && value.GOOGLE_CLIENT_ID && value.GOOGLE_CLIENT_SECRET
        ? {
            clientId: value.GOOGLE_CLIENT_ID,
            clientSecret: value.GOOGLE_CLIENT_SECRET,
          }
        : null,
    emailPassword: flags.authEmailPassword,
  };
}
