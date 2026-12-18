/**
 * Sign in with Apple (INV-ACCOUNT-024..027).
 *
 * The native sheet produces an identity token; the backend decides whether to
 * believe it and answers with the same token pair a password sign-in returns.
 */
import { SESSION_ROUTES } from 'shared';

import NativeAppleSignIn from '../specs/NativeAppleSignIn';
import {
  establishSession,
  isCancel,
  type ProviderOutcome
} from './identitySession';

export type AppleOutcome = ProviderOutcome;

/** Whether this binary and device can offer the Apple sheet (INV-ACCOUNT-027). */
export function appleSignInAvailable(): boolean {
  try {
    return NativeAppleSignIn?.isAvailable() ?? false;
  } catch {
    return false;
  }
}

/** Show the sheet and sign in with what it returns. */
export async function signInWithApple(): Promise<AppleOutcome> {
  if (!NativeAppleSignIn) {
    throw new Error('Sign in with Apple is not available on this build.');
  }
  let credential;
  try {
    credential = await NativeAppleSignIn.signIn();
  } catch (error) {
    if (isCancel(error)) {
      return 'cancelled';
    }
    throw error;
  }
  const name = [credential.givenName, credential.familyName]
    .filter(Boolean)
    .join(' ');
  return establishSession(SESSION_ROUTES.apple, {
    identityToken: credential.identityToken,
    nonce: credential.nonce,
    name
  });
}
