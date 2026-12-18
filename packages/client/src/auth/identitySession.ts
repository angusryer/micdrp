/**
 * Exchange a provider's identity token for a session (INV-ACCOUNT-026, 030).
 *
 * The backend decides whether to believe the token and answers with the same
 * token pair a password sign-in returns; this keeps both halves of it.
 */
import { type SessionMetaDto } from 'shared';

import { backend, type UserRecord } from '../lib/backend';
import { storeRefreshToken } from './refreshToken';

export type ProviderOutcome = 'signedIn' | 'cancelled';

/** Whether a native rejection means the person dismissed the sheet. */
export const isCancel = (error: unknown): boolean =>
  (error as { code?: string } | null)?.code === 'cancelled';

export async function establishSession(
  route: string,
  body: { identityToken: string; nonce: string; name?: string }
): Promise<ProviderOutcome> {
  const auth = await backend.send<{
    token: string;
    record: UserRecord;
    meta?: SessionMetaDto;
  }>(route, { method: 'POST', body });
  await storeRefreshToken(auth.meta?.refreshToken ?? null);
  backend.authStore.save(auth.token, auth.record as never);
  return 'signedIn';
}
