import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';

export interface GoogleProfile {
  sub: string;
  email: string;
  name: string;
}

/**
 * Resolves to the account behind a Google ID token, or null when the token must not be trusted.
 * Rejects only when the token could not be checked at all (Google's signing keys were unreachable).
 */
export type GoogleTokenVerifier = (idToken: string) => Promise<GoogleProfile | null>;

const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const JWKS_URL = new URL('https://www.googleapis.com/oauth2/v3/certs');

const UNTRUSTED_TOKEN = [
  errors.JWTInvalid,
  errors.JWTExpired,
  errors.JWTClaimValidationFailed,
  errors.JWSInvalid,
  errors.JWSSignatureVerificationFailed,
  errors.JWKSNoMatchingKey,
  errors.JOSEAlgNotAllowed,
];

export const createGoogleVerifier = (
  clientId: string,
  keys: JWTVerifyGetKey = createRemoteJWKSet(JWKS_URL),
): GoogleTokenVerifier => {
  return async (idToken) => {
    try {
      const { payload } = await jwtVerify(idToken, keys, {
        issuer: ISSUERS,
        audience: clientId,
        algorithms: ['RS256'],
        requiredClaims: ['exp', 'sub'],
        clockTolerance: 30,
      });
      const { sub, email, name } = payload;
      if (!sub || typeof email !== 'string' || !email) return null;
      if (payload.email_verified !== true && payload.email_verified !== 'true') return null;
      return {
        sub,
        email: email.slice(0, 200),
        name: (typeof name === 'string' && name.trim() ? name.trim() : email.split('@')[0]!).slice(0, 120),
      };
    } catch (error) {
      if (UNTRUSTED_TOKEN.some((kind) => error instanceof kind)) return null;
      throw error;
    }
  };
};
