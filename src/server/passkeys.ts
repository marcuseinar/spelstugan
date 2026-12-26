import { DurableObject } from 'cloudflare:workers';
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server';
import type { Passkey } from './account';

const ALGORITHMS = [-7, -257]; // ES256 and RS256, which between them cover every phone and computer
const CHALLENGE_LIFETIME = 5 * 60_000;

/** One question that a passkey must answer. Each is asked once, so an answer that was overheard is worthless. */
export class Challenge extends DurableObject {
  async issue(purpose: string): Promise<void> {
    this.ctx.storage.kv.put('purpose', purpose);
    await this.ctx.storage.setAlarm(Date.now() + CHALLENGE_LIFETIME);
  }

  async use(purpose: string): Promise<boolean> {
    const right = this.ctx.storage.kv.get('purpose') === purpose;
    await this.ctx.storage.deleteAll();
    return right;
  }

  override async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}

/** The site a passkey belongs to: the whole domain, so the app can move to another part of it without losing them. */
const siteOf = (origin: string): string => {
  const { hostname } = new URL(origin);
  return hostname.split('.').slice(hostname.endsWith('.workers.dev') ? -3 : -2).join('.');
};

type Asked = (challenge: string) => Promise<boolean>;

export const optionsToSave = (origin: string, account: string, name: string, existing: readonly string[]) =>
  generateRegistrationOptions({
    rpName: 'Spelstugan',
    rpID: siteOf(origin),
    userID: new TextEncoder().encode(account),
    userName: name,
    userDisplayName: name,
    excludeCredentials: existing.map((id) => ({ id })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    supportedAlgorithmIDs: ALGORITHMS,
  });

export async function checkSaved(origin: string, response: RegistrationResponseJSON, asked: Asked): Promise<Passkey | null> {
  try {
    const { registrationInfo } = await verifyRegistrationResponse({
      response, expectedChallenge: asked, expectedOrigin: origin, expectedRPID: siteOf(origin), supportedAlgorithmIDs: ALGORITHMS,
    });
    if (!registrationInfo) return null;
    const { id, publicKey, counter } = registrationInfo.credential;
    return { id, publicKey: publicKey.slice().buffer, counter };
  } catch {
    return null;
  }
}

export const optionsToSignIn = (origin: string) => generateAuthenticationOptions({ rpID: siteOf(origin), userVerification: 'required' });

/** Whose passkey this says it is. Not to be believed until it is checked. */
export function claimedAccount(response: AuthenticationResponseJSON | undefined): string | null {
  try {
    const account = atob(String(response?.response.userHandle).replaceAll('-', '+').replaceAll('_', '/'));
    return /^[a-z0-9]{16}$/.test(account) ? account : null;
  } catch {
    return null;
  }
}

/** The passkey as it should be remembered after this use, or null if it isn't theirs. */
export async function checkSignIn(origin: string, response: AuthenticationResponseJSON, passkey: Passkey, asked: Asked): Promise<Passkey | null> {
  try {
    const { verified, authenticationInfo } = await verifyAuthenticationResponse({
      response, expectedChallenge: asked, expectedOrigin: origin, expectedRPID: siteOf(origin),
      credential: { ...passkey, publicKey: new Uint8Array(passkey.publicKey) },
    });
    return verified ? { ...passkey, counter: authenticationInfo.newCounter } : null;
  } catch {
    return null;
  }
}
