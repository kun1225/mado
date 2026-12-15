import { DrizzleQueryError } from 'drizzle-orm';

/**
 * Drizzle puts every value of a failed query in its error: session tokens,
 * emails, whole library records. Logs get the query and Postgres's reason only.
 */
export function toLoggable(value: unknown): unknown {
  if (value instanceof DrizzleQueryError) {
    const cause = value.cause as (Error & { code?: string }) | undefined;
    return `Failed query: ${value.query}\nreason: ${cause?.code ?? ''} ${cause?.message ?? 'unknown'}`;
  }
  // Better Auth logs some errors by their message alone.
  if (typeof value === 'string') return value.split('\nparams: ')[0];
  return value;
}
