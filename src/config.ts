export type AuthConfig =
  | { mode: 'dev'; email: string }
  | { mode: 'access'; team: string; aud: string; serviceTokens: ServiceTokens };

/** Access service token client id (the JWT's `common_name`) to the email of the user it acts as. */
export type ServiceTokens = Record<string, string>;

export interface AppConfig {
  auth: AuthConfig;
  dataDir: string;
  /** GlitchTip/Sentry DSN; uncaught errors are reported when set. */
  sentryDsn?: string;
  /** Signs and verifies calls between tools (`INTERNAL_SECRET`); unset, a tool neither makes nor accepts them. */
  internalSecret?: string;
  /** Base URL of another tool's internal API, `{slug}` replaced (`TOOL_INTERNAL_API_URL`). */
  internalUrlTemplate?: string;
  /** Token that opens GitHub issues for `submit_feedback` (`FEEDBACK_GITHUB_TOKEN`); unset, feedback goes to GlitchTip. */
  feedbackGithubToken?: string;
}

type Env = Record<string, string | undefined>;

/** AUTH_MODE has no default: a deployment that forgets it refuses to start. */
export function authConfigFromEnv(env: Env): AuthConfig {
  switch (env.AUTH_MODE) {
    case 'dev':
      if (env.NODE_ENV === 'production') throw new Error('AUTH_MODE=dev is for local use and is refused when NODE_ENV=production');
      return { mode: 'dev', email: (env.DEV_USER_EMAIL || 'dev@cbxm.tools.local').toLowerCase() };
    case 'access': {
      const aud = env.CF_ACCESS_AUD?.trim();
      if (!aud) throw new Error('CF_ACCESS_AUD (the Access application AUD tag) is required when AUTH_MODE=access');
      return {
        mode: 'access',
        team: env.CF_ACCESS_TEAM?.trim() || 'cbxm-io',
        aud,
        serviceTokens: parseServiceTokens(env.SERVICE_TOKENS),
      };
    }
    default:
      throw new Error('AUTH_MODE must be set: "access" (Cloudflare Access JWT) or "dev" (fixed local user)');
  }
}

/** `<client_id>=<email>,...`. A malformed entry is an error: a typo must not silently leave a token unmapped or mapped to the wrong user. */
export function parseServiceTokens(value: string | undefined): ServiceTokens {
  const tokens: ServiceTokens = {};
  for (const entry of (value ?? '').split(',')) {
    if (entry.trim() === '') continue;
    const at = entry.indexOf('=');
    const clientId = entry.slice(0, at).trim();
    const email = entry.slice(at + 1).trim().toLowerCase();
    if (at < 1 || clientId === '' || !email.includes('@')) {
      throw new Error('SERVICE_TOKENS must be <client_id>=<email>,<client_id>=<email>,...');
    }
    tokens[clientId] = email;
  }
  return tokens;
}

/** Unset is allowed (no calls between tools); a short one is a mistake that would make assertions guessable. */
export function internalSecretFromEnv(env: Env): string | undefined {
  const secret = env.INTERNAL_SECRET?.trim();
  if (!secret) return undefined;
  if (secret.length < 32) throw new Error('INTERNAL_SECRET must be at least 32 characters (openssl rand -hex 32)');
  return secret;
}

export function configFromEnv(env: Env): AppConfig {
  return {
    auth: authConfigFromEnv(env),
    dataDir: env.DATA_DIR || 'data',
    sentryDsn: env.SENTRY_DSN?.trim() || undefined,
    internalSecret: internalSecretFromEnv(env),
    internalUrlTemplate: env.TOOL_INTERNAL_API_URL?.trim() || undefined,
    feedbackGithubToken: env.FEEDBACK_GITHUB_TOKEN?.trim() || undefined,
  };
}
