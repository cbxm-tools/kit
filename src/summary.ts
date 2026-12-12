import { z } from 'zod';

/**
 * What a tool's optional `summary` action returns: a glanceable line for the
 * launcher's card for the tool, and for cbxm.app. `href` is a path on the
 * tool (starting with `/`) or an https URL.
 */
export const summarySchema = z.object({
  title: z.string().max(80),
  value: z.string().max(40).optional(),
  detail: z.string().max(200).optional(),
  href: z
    .string()
    .max(500)
    .refine((h) => /^(\/(?![\/\\])|https:\/\/)/.test(h), 'href must be a path starting with / or an https URL')
    .optional(),
  status: z.enum(['ok', 'warn', 'danger']).optional(),
});

export type Summary = z.infer<typeof summarySchema>;

export const SUMMARY_ACTION = 'summary';
