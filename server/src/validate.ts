import type { Response } from 'express';
import { z } from 'zod';

/** Parses input with a schema; on failure sends a 400 with the first issue and returns null. */
export function parse<T extends z.ZodType>(schema: T, input: unknown, res: Response): z.infer<T> | null {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const where = issue?.path.length ? `${issue.path.join('.')}: ` : '';
  res.status(400).json({ error: `${where}${issue?.message ?? 'Invalid request'}` });
  return null;
}
