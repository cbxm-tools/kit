import { createMcpHandler, fromJsonSchema, McpServer, type AuthInfo, type CallToolResult, type JsonSchemaType } from '@modelcontextprotocol/server';
import { ZodError } from 'zod';
import { ActionError, contentResultSchema, type Action, type McpContent, type RunAction } from './actions.ts';
import { reportError } from './errors.ts';
import type { User } from './types.ts';

const SERVER_VERSION = '0.3.0';

/** A tool the kit serves over MCP that is not one of the tool's own actions (the launcher's aggregate of every tool). */
export interface McpToolSpec {
  name: string;
  title: string;
  description: string;
  /** JSON Schema of the arguments (an object). */
  inputSchema: Record<string, unknown>;
  readOnly?: boolean;
  destructive?: boolean;
  /** A JSON text result, or MCP content (text and images). */
  call(args: unknown): Promise<{ text: string; isError?: boolean } | { content: McpContent[]; isError?: boolean }>;
}

/** Supplies extra MCP tools for one request, for the user it was authenticated as. `token` is that request's Access JWT ('' in dev mode), to pass on to a downstream tool unchanged. */
export type McpToolSource = (ctx: { user: User; token: string }) => Promise<readonly McpToolSpec[]> | readonly McpToolSpec[];

/**
 * The `/mcp` handler: a stateless Streamable HTTP server whose tools are the
 * tool's actions, run as the authenticated user. `instructions` is the
 * server's description for the model.
 */
export function createMcp(name: string, actions: readonly Action<any, any>[], run: RunAction, extraTools?: McpToolSource, instructions?: string) {
  return createMcpHandler(
    async ({ authInfo }) => {
      const user = authInfo?.extra?.user as User | undefined;
      if (!user) throw new Error('MCP request reached the handler without an authenticated user');
      const server = new McpServer({ name, version: SERVER_VERSION }, instructions ? { instructions } : undefined);
      for (const action of actions) {
        server.registerTool(
          action.name,
          {
            title: action.title,
            description: action.description,
            inputSchema: action.input,
            annotations: {
              title: action.title,
              readOnlyHint: action.readOnly ?? false,
              destructiveHint: action.destructive ?? false,
              openWorldHint: false,
            },
          },
          async (args: unknown): Promise<CallToolResult> => {
            try {
              const result = await run(user, action, args);
              if (action.content) return { content: contentResultSchema.parse(result).content };
              return { content: [{ type: 'text', text: JSON.stringify(result ?? null) }] };
            } catch (err) {
              return { isError: true, content: [{ type: 'text', text: errorText(err) }] };
            }
          },
        );
      }
      for (const spec of await extraTools?.({ user, token: authInfo?.token ?? '' }) ?? []) {
        server.registerTool(
          spec.name,
          {
            title: spec.title,
            description: spec.description,
            inputSchema: fromJsonSchema(spec.inputSchema as JsonSchemaType),
            annotations: {
              title: spec.title,
              readOnlyHint: spec.readOnly ?? false,
              destructiveHint: spec.destructive ?? false,
              openWorldHint: false,
            },
          },
          async (args: unknown): Promise<CallToolResult> => {
            const result = await spec.call(args);
            if ('content' in result) return { isError: result.isError, content: result.content };
            return { isError: result.isError, content: [{ type: 'text', text: result.text }] };
          },
        );
      }
      return server;
    },
    { onerror: (err) => console.error(`[mcp] ${err.message}`) },
  );
}

export function authInfoFor(user: User, token = ''): AuthInfo {
  return { token, clientId: user.email, scopes: [], extra: { user } };
}

function errorText(err: unknown): string {
  if (err instanceof ActionError) return err.message;
  if (err instanceof ZodError) return `Invalid input: ${err.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ')}`;
  console.error('[mcp] action failed:', err);
  reportError(err);
  return 'The action failed.';
}
