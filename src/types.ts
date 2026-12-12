export interface User {
  id: number;
  email: string;
  /** Set when the request came from an Access service token acting as this user, not from their login. */
  service?: true;
}

export type KitEnv = { Variables: { user: User } };
