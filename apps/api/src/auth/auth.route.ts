import { Hono } from 'hono';

import type { AppGetClientIp } from '../app.type.js';

import type { AuthInstance } from './auth.type.js';

const CLIENT_IP_HEADER = 'x-mado-client-ip';

export function createAuthRouter(
  auth: AuthInstance,
  getClientIp: AppGetClientIp,
) {
  const router = new Hono();
  router.all('/auth/*', (c) =>
    auth.handler(withClientIp(c.req.raw, getClientIp(c))),
  );
  return router;
}

// *** withClientIp ***
// Set it ourselves so a client cannot pick its own rate-limit identity.
function withClientIp(request: Request, ip: string | undefined): Request {
  const headers = new Headers(request.headers);
  headers.delete(CLIENT_IP_HEADER);
  if (ip) headers.set(CLIENT_IP_HEADER, ip);
  return new Request(request, { headers });
}
