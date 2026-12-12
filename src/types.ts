export interface User {
  id: number;
  email: string;
}

export type KitEnv = { Variables: { user: User } };
