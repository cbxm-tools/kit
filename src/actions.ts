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
  handler(ctx: ActionContext, input: z.output<S>): O | Promise<O>;
}

export function defineAction<S extends z.ZodObject, O>(action: Action<S, O>): Action<S, O> {
  return action;
}

/** A refusal the caller can act on: bad input, a missing row. Carries the HTTP status the web routes answer with. */
export class ActionError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 = 400,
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
