/**
 * Codegen spec for Sign in with Google (INV-ACCOUNT-028, 031).
 *
 * Native because the sheet is ASWebAuthenticationSession, and because PKCE
 * and the nonce need a secure random source and SHA-256, which the JavaScript
 * runtime lacks. The module runs Google's OAuth code flow as an installed iOS
 * client and hands back only the ID token: the backend, not this module,
 * decides whether to believe it.
 */
import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export type GoogleCredential = {
  /** Google's signed ID token (a JWT). */
  identityToken: string;
  /** The nonce whose SHA-256 the token carries. */
  nonce: string;
};

export interface Spec extends TurboModule {
  /** Whether this device can show the sheet. */
  isAvailable(): boolean;
  /**
   * Run the sign-in for the iOS OAuth client `clientId`. Rejects with code
   * `cancelled` when the person dismisses it, and `failed` for anything else.
   */
  signIn(clientId: string): Promise<GoogleCredential>;
}

/** `get`, never `getEnforcing`: an older binary has no such module (INV-ACCOUNT-031). */
export default TurboModuleRegistry.get<Spec>('NativeGoogleSignIn');
