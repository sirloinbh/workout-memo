// Response schemas for the operation table (#596). Each area file exports a map from a route key of the table in
// openapi.ts to [component name, Zod schema of the JSON the route sends on success]. `withResponses` attaches them, so the
// OpenAPI document describes every success body and test/responses-*.integration.test.ts checks real answers with
// `expectResponse`. A schema lists exactly what the route sends: a field it leaves out fails the test.
import { z, type ZodType } from 'zod/v4';

import type { Operation } from './standard/openapi.js';

export type Responses = Record<string, [name: string, schema: ZodType]>;

/** The `{ ok: true }` answer of the delete routes. */
export const okResponse = z.object({ ok: z.literal(true) });
/** A plain date as the API sends it (YYYY-MM-DD). */
export const dateText = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Puts each response schema on its operation. A route key that is not in the table is a mistake, so it throws. */
export function withResponses(
  operations: Record<string, Operation>,
  ...maps: Responses[]
): Record<string, Operation> {
  const out = { ...operations };
  for (const map of maps)
    for (const [route, response] of Object.entries(map)) {
      if (!out[route])
        throw new Error(
          `${route}: a response schema for a route that is not in the operation table`,
        );
      out[route] = { ...out[route], response };
    }
  return out;
}
