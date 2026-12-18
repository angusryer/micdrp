/** The identity providers a person can sign in with (INV-ACCOUNT-024..031). */
import { signInWithApple } from './appleSignIn';
import { signInWithGoogle } from './googleSignIn';

export const PROVIDERS = {
  apple: { label: 'Apple', signIn: signInWithApple },
  google: { label: 'Google', signIn: signInWithGoogle }
} as const;

export type IdentityProvider = keyof typeof PROVIDERS;
