import * as Sentry from '@sentry/bun';

let enabled = false;

const DROPPED_HEADERS = /^(cf-connecting-ip|x-forwarded-for|x-real-ip|forwarded|true-client-ip|cookie|set-cookie|authorization|cf-access-.*|cbxm-internal-.*)$/i;

/** Second layer behind `dataCollection`: an event carries the error and where it happened, never what a user sent or who they are. */
export function scrubEvent<E extends Sentry.ErrorEvent>(event: E): E {
  if (event.request) {
    delete event.request.data;
    delete event.request.cookies;
    delete event.request.query_string;
    if (event.request.url) event.request.url = event.request.url.split(/[?#]/)[0]!;
    if (event.request.headers) {
      for (const name of Object.keys(event.request.headers)) if (DROPPED_HEADERS.test(name)) delete event.request.headers[name];
    }
  }
  if (event.user) {
    delete event.user.ip_address;
    delete event.user.email;
    delete event.user.username;
  }
  return event;
}

/**
 * Starts reporting uncaught errors (including unhandled rejections) to the
 * GlitchTip/Sentry project behind `dsn`. Does nothing without one. Request
 * bodies, cookies, headers, query strings and client IPs are not collected:
 * the tools hold personal data.
 */
export function initErrorReporting(dsn: string | undefined, tool: string): void {
  if (!dsn || enabled) return;
  Sentry.init({
    dsn,
    serverName: tool,
    tracesSampleRate: 0,
    initialScope: { tags: { tool } },
    dataCollection: { httpBodies: [], userInfo: false, cookies: false, httpHeaders: false, urlQueryParams: false },
    beforeSend: scrubEvent,
  });
  enabled = true;
}

export function reportingEnabled(): boolean {
  return enabled;
}

/** Reports an error the kit caught on the caller's behalf. A no-op unless reporting is on. */
export function reportError(err: unknown): void {
  if (enabled) Sentry.captureException(err);
}

/** Sends what is queued and stops reporting. */
export async function stopErrorReporting(): Promise<void> {
  if (!enabled) return;
  await Sentry.close(2000);
  enabled = false;
}
