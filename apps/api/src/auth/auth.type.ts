import type { DB } from '@better-auth/drizzle-adapter';

import type { createAuth } from './auth.js';
import type { USER_PLANS } from './auth.model.js';

export type AuthInstance = ReturnType<typeof createAuth>;

export type AuthUserPlan = (typeof USER_PLANS)[number];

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

export type AuthVariables = {
  auth: NonNullable<Awaited<ReturnType<AuthInstance['api']['getSession']>>>;
};
