import type { DB } from '@better-auth/drizzle-adapter';

import type { createAuth } from './auth.js';

export type AuthInstance = ReturnType<typeof createAuth>;

// Why: only the paid plan may use cloud storage (sync), because it costs us money.
export const AUTH_USER_PLANS = ['free', 'paid'] as const;

export type AuthUserPlan = (typeof AUTH_USER_PLANS)[number];

export type AuthConfig = {
  databaseUrl: string;
  secret: string;
  baseUrl: string;
  webOrigin: string;
  production: boolean;
  smtp: {
    host: string;
    port: number;
    secure: boolean;
    user?: string;
    password?: string;
    from: string;
  };
  // null when the Google flag is off.
  google: AuthGoogleConfig | null;
  emailPassword: boolean;
};

export type AuthGoogleConfig = {
  clientId: string;
  clientSecret: string;
};

export type AuthDependencies = {
  database: DB;
  config: AuthConfig;
  mailer?: {
    sendMail: (message: {
      from: string;
      to: string;
      subject: string;
      text: string;
    }) => Promise<unknown>;
  };
};
