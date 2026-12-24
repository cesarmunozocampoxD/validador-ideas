import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTPayload } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { createGoogleVerifier, type GoogleTokenVerifier } from '../src/lib/google';

const CLIENT_ID = 'cliente.apps.googleusercontent.com';

describe('createGoogleVerifier', () => {
  let verify: GoogleTokenVerifier;
  let sign: (claims?: JWTPayload, key?: CryptoKey, expiresIn?: string) => Promise<string>;
  let strangerKey: CryptoKey;

  beforeAll(async () => {
    const google = await generateKeyPair('RS256');
    strangerKey = (await generateKeyPair('RS256')).privateKey;
    const jwk = { ...(await exportJWK(google.publicKey)), kid: 'google-1', alg: 'RS256', use: 'sig' };
    verify = createGoogleVerifier(CLIENT_ID, createLocalJWKSet({ keys: [jwk] }));
    sign = (claims = {}, key = google.privateKey, expiresIn = '1h') =>
      new SignJWT({
        iss: 'https://accounts.google.com',
        aud: CLIENT_ID,
        sub: '1234567890',
        email: 'ana@example.com',
        email_verified: true,
        name: 'Ana López',
        ...claims,
      })
        .setProtectedHeader({ alg: 'RS256', kid: 'google-1' })
        .setIssuedAt()
        .setExpirationTime(expiresIn)
        .sign(key);
  });

  it('accepts a token Google signed for this app', async () => {
    expect(await verify(await sign())).toEqual({ sub: '1234567890', email: 'ana@example.com', name: 'Ana López' });
    expect(await verify(await sign({ iss: 'accounts.google.com' }))).not.toBeNull();
    expect((await verify(await sign({ name: undefined })))?.name).toBe('ana');
  });

  it('rejects a token signed with another key', async () => {
    expect(await verify(await sign({}, strangerKey))).toBeNull();
  });

  it('rejects an expired token', async () => {
    expect(await verify(await sign({}, undefined, '-5m'))).toBeNull();
  });

  it('rejects a token issued for another app or by another issuer', async () => {
    expect(await verify(await sign({ aud: 'otra-app.apps.googleusercontent.com' }))).toBeNull();
    expect(await verify(await sign({ iss: 'https://accounts.example.com' }))).toBeNull();
  });

  it('rejects an account whose email is not verified', async () => {
    expect(await verify(await sign({ email_verified: false }))).toBeNull();
    expect(await verify(await sign({ email_verified: undefined }))).toBeNull();
    expect(await verify(await sign({ email: undefined }))).toBeNull();
  });

  it('rejects anything that is not a signed token', async () => {
    expect(await verify('no-es-un-token')).toBeNull();
    const [header, payload] = (await sign()).split('.');
    expect(await verify(`${header}.${payload}.`)).toBeNull();
  });
});
