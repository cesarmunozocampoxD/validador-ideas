export interface SessionUser {
  name: string;
  email: string;
}

/** What `GET /api/me` answers, with or without a session. */
export interface SessionState {
  user: SessionUser | null;
  /** OAuth client ID for Google Identity Services, served at runtime so the web build needs no VITE_* variable. */
  googleClientId: string | null;
  /** True only with LLM_MODE=mock and no GOOGLE_CLIENT_ID: the API signs in a local test account instead. */
  demoLogin: boolean;
}
