/**
 * Sign in with Google (INV-ACCOUNT-028..031).
 *
 * The native module runs Google's OAuth flow for the iOS client id compiled
 * into this binary and returns Google's ID token; the backend decides whether
 * to believe it. The client id is a build value, so a binary built without
 * one never offers the button.
 */
import Config from 'react-native-config';
import { SESSION_ROUTES } from 'shared';

import NativeGoogleSignIn from '../specs/NativeGoogleSignIn';
import {
  establishSession,
  isCancel,
  type ProviderOutcome
} from './identitySession';

const clientId = (): string => (Config.GOOGLE_IOS_CLIENT_ID ?? '').trim();

/** Whether this binary can offer the Google sheet (INV-ACCOUNT-031). */
export function googleSignInAvailable(): boolean {
  try {
    return (NativeGoogleSignIn?.isAvailable() ?? false) && clientId() !== '';
  } catch {
    return false;
  }
}

/** Show the sheet and sign in with what it returns. */
export async function signInWithGoogle(): Promise<ProviderOutcome> {
  if (!NativeGoogleSignIn || clientId() === '') {
    throw new Error('Sign in with Google is not available on this build.');
  }
  let credential;
  try {
    credential = await NativeGoogleSignIn.signIn(clientId());
  } catch (error) {
    if (isCancel(error)) {
      return 'cancelled';
    }
    throw error;
  }
  return establishSession(SESSION_ROUTES.google, {
    identityToken: credential.identityToken,
    nonce: credential.nonce
  });
}
