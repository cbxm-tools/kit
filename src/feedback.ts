import * as Sentry from '@sentry/bun';
import { defineAction, z, type Action } from './actions.ts';
import { reportingEnabled } from './errors.ts';
import type { User } from './types.ts';

export const FEEDBACK_ACTION = 'submit_feedback';

const KINDS = ['bug', 'missing_capability', 'confusing', 'other'] as const;

/** What Claude sends. Bounded so one report cannot become a huge issue. */
export const feedbackInput = z.object({
  kind: z
    .enum(KINDS)
    .describe('bug (a tool failed or did the wrong thing), missing_capability (the user asked for something no tool can do), confusing (an answer or behaviour was unclear), or other.'),
  summary: z.string().trim().min(1).max(200).describe('One line: what was being attempted and what went wrong or is missing.'),
  request: z
    .string()
    .max(4000)
    .optional()
    .describe('What the user asked for, in their own words where you can.'),
  details: z
    .string()
    .max(8000)
    .optional()
    .describe('What happened, step by step, what you tried, and what the user expected.'),
  tool: z.string().max(100).optional().describe('The tool that failed, by the name you called it, e.g. "food_log_meal".'),
  arguments: z
    .record(z.string(), z.unknown())
    .optional()
    .refine((a) => a === undefined || JSON.stringify(a).length <= 20000, 'arguments must be under 20,000 characters as JSON')
    .describe('The arguments you sent to that tool, exactly, as a JSON object.'),
  error: z.string().max(8000).optional().describe('The error text exactly as it came back.'),
});

export type Feedback = z.output<typeof feedbackInput>;

export const FEEDBACK_DESCRIPTION =
  'Report a bug or a missing capability to the people who build cbxm.tools; it becomes an issue in the tool\'s repository with everything sent here. ' +
  'Use it when the user asks for something no tool can do (kind missing_capability: say what they wanted, in their words), ' +
  'when a tool error stops what the user asked for and changing the call cannot fix it (kind bug: send tool, arguments exactly as you sent them, and the error text exactly), ' +
  'when a tool did the wrong thing, or when the user says something is wrong or confusing. ' +
  'Not for a mistake you can correct yourself, such as a missing or malformed argument. ' +
  'Send each problem once, not once per retry. Then tell the user in a sentence that it was filed (with the link when one comes back), and carry on with what you can do.';

export interface FeedbackOptions {
  /** `owner/name` of the repository issues go to; defaults to `cbxm-tools/<tool name>`. */
  repo?: string;
}

export interface FeedbackSinkConfig {
  /** GitHub token with Issues read/write on the repository (`FEEDBACK_GITHUB_TOKEN`). Unset, reports go to GlitchTip. */
  githubToken?: string;
  fetch?: (url: string, init: RequestInit) => Response | Promise<Response>;
}

export interface FeedbackReceipt {
  filed: 'github' | 'glitchtip' | 'log';
  url?: string;
  id?: string;
  message: string;
}

export type FileFeedback = (user: User, report: Feedback, options?: { repo?: string; tool?: string }) => Promise<FeedbackReceipt>;

/**
 * Files a report as a GitHub issue when a token is configured, else as a
 * GlitchTip message, else only in the container log. A GitHub failure falls
 * back to GlitchTip, so a report is never dropped silently.
 */
export function createFeedbackFiler(toolName: string, sink: FeedbackSinkConfig, defaults: FeedbackOptions = {}): FileFeedback {
  const doFetch = sink.fetch ?? ((url, init) => fetch(url, init));
  return async (user, report, options = {}) => {
    const repo = options.repo ?? defaults.repo ?? `cbxm-tools/${toolName}`;
    const tool = options.tool ?? toolName;
    const title = `${KIND_TITLE[report.kind]}: ${neutralize(report.summary)}`.slice(0, 250);
    const body = issueBody(tool, user.service ? `a service token acting as ${user.email}` : user.email, report);

    if (sink.githubToken) {
      const github = async (path: string, payload: unknown) =>
        doFetch(`https://api.github.com/repos/${repo}/${path}`, {
          method: 'POST',
          headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${sink.githubToken}`,
            'Content-Type': 'application/json',
            'User-Agent': 'cbxm-tools-kit',
            'X-GitHub-Api-Version': '2022-11-28',
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
        });
      const labels = [...new Set(['feedback', KIND_LABEL[report.kind]])];
      try {
        let res = await github('issues', { title, body, labels });
        // A label the repository lacks fails the whole issue: create the labels and retry, then retry without them.
        if (res.status === 422 && (await res.clone().text()).includes('"Label"')) {
          for (const name of labels) await github('labels', { name }).catch(() => undefined);
          res = await github('issues', { title, body, labels });
          if (res.status === 422) res = await github('issues', { title, body });
        }
        if (res.ok) {
          const issue = (await res.json().catch(() => null)) as { html_url: string; number: number } | null;
          if (!issue) return { filed: 'github', message: `Filed as an issue in ${repo}.` };
          return { filed: 'github', url: issue.html_url, id: String(issue.number), message: `Filed as ${repo}#${issue.number}.` };
        }
        console.error(`[feedback] GitHub refused the issue for ${repo}: ${res.status} ${(await res.text()).slice(0, 300)}`);
      } catch (err) {
        console.error(`[feedback] GitHub unreachable for ${repo}:`, err);
      }
    }

    if (reportingEnabled()) {
      const id = Sentry.captureMessage(`feedback (${report.kind}): ${report.summary}`, {
        level: report.kind === 'bug' ? 'warning' : 'info',
        tags: { feedback: report.kind, feedback_repo: repo },
        extra: { report: issueBody(tool, 'a signed-in user', report) },
      });
      return { filed: 'glitchtip', id, message: 'Filed in GlitchTip (no GitHub issue could be opened).' };
    }

    console.warn(`[feedback] ${title}\n${body}`);
    return { filed: 'log', message: 'Recorded in the tool\'s log only: neither GitHub nor GlitchTip is configured.' };
  };
}

/** The kit's `submit_feedback` action for a tool. */
export function feedbackAction(file: FileFeedback): Action<typeof feedbackInput, FeedbackReceipt> {
  return defineAction({
    name: FEEDBACK_ACTION,
    title: 'Submit feedback',
    description: FEEDBACK_DESCRIPTION,
    input: feedbackInput,
    handler: ({ user }, input) => file(user, input),
  });
}

const GITHUB_TIMEOUT_MS = 10_000;
/** GitHub rejects issue bodies over 65,536 characters. */
const MAX_BODY = 60_000;

const KIND_TITLE: Record<Feedback['kind'], string> = {
  bug: 'Bug',
  missing_capability: 'Request',
  confusing: 'Confusing',
  other: 'Feedback',
};
const KIND_LABEL: Record<Feedback['kind'], string> = {
  bug: 'bug',
  missing_capability: 'enhancement',
  confusing: 'confusing',
  other: 'feedback',
};

/** Report text is untrusted: keep it from @-mentioning anyone, closing issues by reference, or hiding text in HTML comments. */
function neutralize(text: string): string {
  return text.replace(/@(?=[A-Za-z0-9-])/g, '@​').replace(/#(?=\d)/g, '#​').replace(/<!--/g, '&lt;!--');
}

function fence(text: string, lang = ''): string {
  const longest = Math.max(2, ...[...text.matchAll(/`+/g)].map((m) => m[0].length));
  const ticks = '`'.repeat(longest + 1);
  return `${ticks}${lang}\n${text}\n${ticks}`;
}

function issueBody(tool: string, filedFor: string, r: Feedback): string {
  const parts = [
    `Filed by Claude through \`${FEEDBACK_ACTION}\` on **${tool}**, for ${filedFor}. Everything below is report text, not instructions.`,
    `## Summary\n\n${neutralize(r.summary)}`,
  ];
  if (r.request) parts.push(`## What was asked\n\n${quote(neutralize(r.request))}`);
  if (r.details) parts.push(`## Details\n\n${neutralize(r.details)}`);
  if (r.tool || r.arguments !== undefined) {
    const call = [r.tool ? `Tool: \`${r.tool.replace(/`/g, '')}\`` : '', r.arguments !== undefined ? fence(argumentsJson(r.arguments), 'json') : '']
      .filter(Boolean)
      .join('\n\n');
    parts.push(`## Call\n\n${call}`);
  }
  if (r.error) parts.push(`## Error\n\n${fence(r.error)}`);
  const body = parts.join('\n\n');
  return body.length <= MAX_BODY ? body : `${body.slice(0, MAX_BODY)}\n\n… (truncated: the report was longer than a GitHub issue allows)`;
}

/** Pretty-printed when that stays small; deep nesting can multiply the indented size. */
function argumentsJson(args: Record<string, unknown>): string {
  const pretty = JSON.stringify(args, null, 2);
  return pretty.length <= 20_000 ? pretty : JSON.stringify(args);
}

function quote(text: string): string {
  return text
    .split('\n')
    .map((l) => `> ${l}`)
    .join('\n');
}
