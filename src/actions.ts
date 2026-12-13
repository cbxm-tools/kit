import { z } from 'zod';
import type { ToolDb, UserDb } from './db.ts';
import type { User } from './types.ts';

export { z };

export interface ActionContext {
  user: User;
  /** Queries scoped to `user`. */
  db: UserDb;
}

/**
 * One thing a tool can do. The web routes and the `/mcp` tools both run
 * actions, so the UI and Claude see the same behaviour. `input` is a zod
 * object; its descriptions become the MCP tool's argument docs.
 */
export interface Action<S extends z.ZodObject = z.ZodObject, O = unknown> {
  /** MCP tool name: snake_case, unique within the tool. */
  name: string;
  title: string;
  description: string;
  input: S;
  readOnly?: boolean;
  destructive?: boolean;
  /**
   * The handler returns MCP content (`ContentResult`: text and images) rather
   * than a JSON value. `/mcp` passes it on as the tool's content, `/api`
   * answers it as JSON, and the launcher's aggregate passes it on too.
   */
  content?: boolean;
  handler(ctx: ActionContext, input: z.output<S>): O | Promise<O>;
}

export const mcpContentSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string() }),
  z.object({ type: z.literal('image'), data: z.base64(), mimeType: z.string().regex(/^image\/[a-z0-9.+-]+$/) }),
]);

/** What an action with `content: true` returns. */
export const contentResultSchema = z.object({ content: z.array(mcpContentSchema).min(1) });

export type McpContent = z.infer<typeof mcpContentSchema>;
export type ContentResult = z.infer<typeof contentResultSchema>;

/** An image for a `ContentResult`. */
export function imageContent(bytes: Uint8Array, mimeType: string): McpContent {
  return { type: 'image', data: Buffer.from(bytes).toString('base64'), mimeType };
}

export function defineAction<S extends z.ZodObject, O>(action: Action<S, O>): Action<S, O> {
  return action;
}

/**
 * A refusal the caller can act on: bad input (400), not allowed (403), a
 * missing row (404), a conflict (409), too many calls (429), a device or
 * service the tool depends on being unavailable (503). Carries the HTTP status
 * the web routes and `/api` answer with.
 */
export class ActionError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 403 | 404 | 409 | 429 | 503 = 400,
  ) {
    super(message);
    this.name = 'ActionError';
  }
}

export type RunAction = <S extends z.ZodObject, O>(user: User, action: Action<S, O>, input: unknown) => Promise<O>;

/** Validates `input` against the action's schema, then runs it for `user`. */
export function createRunner(db: ToolDb): RunAction {
  return async (user, action, input) => action.handler({ user, db: db.forUser(user) }, action.input.parse(input));
}
