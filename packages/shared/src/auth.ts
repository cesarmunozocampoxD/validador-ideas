export interface SessionUser {
  name: string;
  email: string;
}

/** How many conversations an account may start. Each one counts for 24 hours from the moment it is started. */
export interface ConversationQuota {
  /** Conversations per 24 hours; `null` for accounts without a limit. */
  limit: number | null;
  /** How many can be started right now; `null` without a limit. */
  remaining: number | null;
  /** When the next one in use is given back (ISO date); `null` if none is in use. */
  nextAvailableAt: string | null;
}

/** What `GET /api/me` answers, with or without a session. */
export interface SessionState {
  user: SessionUser | null;
  /** `null` only when nobody is signed in. */
  quota: ConversationQuota | null;
  /** OAuth client ID for Google Identity Services, served at runtime so the web build needs no VITE_* variable. */
  googleClientId: string | null;
  /** True only with LLM_MODE=mock and no GOOGLE_CLIENT_ID: the API signs in a local test account instead. */
  demoLogin: boolean;
}
