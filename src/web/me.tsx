import { startAuthentication, startRegistration, WebAuthnError } from '@simplewebauthn/browser';
import type { PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import { useCallback, useEffect, useState } from 'react';
import type { Answer } from './api';
import { post } from './api';

export interface Me {
  readonly signedIn: boolean;
  readonly passkeys: number;
  readonly groups: readonly { readonly id: string; readonly name: string }[];
}

export const askMe = (): Promise<Answer<Me>> => post<Me>('/me');

/** Who is signed in here, once that is known, and a way to ask again. */
export function useMe(): [Me | null, () => void] {
  const [me, setMe] = useState<Me | null>(null);
  const ask = useCallback(() => void askMe().then((answer) => 'ok' in answer && setMe(answer.ok)), []);
  useEffect(ask, [ask]);
  return [me, ask];
}

/** Makes a passkey on this device. Returns what went wrong, or null. */
export async function savePasskey(name: string): Promise<string | null> {
  const options = await post<PublicKeyCredentialCreationOptionsJSON>('/passkey/new', { name });
  if ('problem' in options) return options.problem;
  try {
    const saved = await post('/passkey/save', { response: await startRegistration({ optionsJSON: options.ok }) });
    return 'problem' in saved ? saved.problem : null;
  } catch (error) {
    return problemWith(error);
  }
}

async function signIn(): Promise<string | null> {
  const options = await post<PublicKeyCredentialRequestOptionsJSON>('/passkey/ask');
  if ('problem' in options) return options.problem;
  try {
    const signedIn = await post('/passkey/sign-in', { response: await startAuthentication({ optionsJSON: options.ok }) });
    return 'problem' in signedIn ? signedIn.problem : null;
  } catch (error) {
    return problemWith(error);
  }
}

function problemWith(error: unknown): string {
  if (error instanceof WebAuthnError && error.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') return 'This device already has your passkey.';
  if (error instanceof Error && error.name === 'NotAllowedError') return 'No passkey was used. Try again when you are ready.';
  return "This browser can't use passkeys here.";
}

export function SignInButton({ onSignedIn }: { onSignedIn: () => void }) {
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const enter = async (): Promise<void> => {
    setBusy(true);
    const wrong = await signIn();
    setBusy(false);
    setProblem(wrong);
    if (wrong === null) onSignedIn();
  };
  return (
    <>
      <button type="button" className="primary" disabled={busy} onClick={() => void enter()}>Sign in with a passkey</button>
      {problem !== null && <p className="problem" role="alert">{problem}</p>}
    </>
  );
}
