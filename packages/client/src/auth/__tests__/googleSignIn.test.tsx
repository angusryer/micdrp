/**
 * Sign in with Google on the client (INV-ACCOUNT-030, 031). Whether a token is
 * believed is the backend's to decide, proven by backend/verify-signin.mjs.
 */
import {
  fireEvent,
  render,
  screen,
  waitFor
} from '@testing-library/react-native';
import React from 'react';
import Config from 'react-native-config';
import { SESSION_ROUTES } from 'shared';

const mockNative = { isAvailable: jest.fn(() => true), signIn: jest.fn() };
let mockPresent = true;

jest.mock('../../specs/NativeGoogleSignIn', () => ({
  __esModule: true,
  get default() {
    return mockPresent ? mockNative : null;
  }
}));
jest.mock('../../lib/backend', () => {
  const fake = jest.requireActual('../../testing/fakeBackend') as {
    fakeBackend: unknown;
  };
  return {
    __esModule: true,
    backend: fake.fakeBackend,
    default: fake.fakeBackend,
    COLLECTIONS: { users: 'users' }
  };
});

import GoogleSignInButton from '../../screens/Login/GoogleSignInButton';
import {
  fakeBackend,
  fakeSent,
  onFakeSend,
  resetFakeBackend
} from '../../testing/fakeBackend';
import { fakeJwt, resetFakeSession } from '../../testing/fakeSession';
import { AuthProvider } from '../AuthContext';
import { currentRefreshToken } from '../refreshToken';

const CLIENT_ID = '123-abc.apps.googleusercontent.com';
const label = 'Sign in with Google';

async function renderButton(onError = jest.fn()) {
  await render(
    <AuthProvider>
      <GoogleSignInButton isDisabled={false} onError={onError} />
    </AuthProvider>
  );
  return onError;
}

beforeEach(async () => {
  resetFakeBackend();
  await resetFakeSession();
  mockPresent = true;
  mockNative.signIn.mockReset();
  Object.assign(Config, { GOOGLE_IOS_CLIENT_ID: CLIENT_ID });
});

it('offers no button on a binary without the module', async () => {
  mockPresent = false;
  await renderButton();
  await waitFor(() => expect(screen.queryByLabelText(label)).toBeNull());
});

it('offers no button on a binary built without a client id', async () => {
  Object.assign(Config, { GOOGLE_IOS_CLIENT_ID: '' });
  await renderButton();
  await waitFor(() => expect(screen.queryByLabelText(label)).toBeNull());
});

it('signs in with the token and keeps the refresh token', async () => {
  mockNative.signIn.mockResolvedValue({ identityToken: 'g.jwt', nonce: 'n1' });
  onFakeSend(() =>
    Promise.resolve({
      token: fakeJwt(3600, 'g1'),
      record: { id: 'g1', email: 'ada@micdrp.test', created: '', updated: '' },
      meta: { refreshToken: 'google-refresh' }
    })
  );
  await renderButton();
  await fireEvent.press(await screen.findByLabelText(label));
  await waitFor(() => expect(currentRefreshToken()).toBe('google-refresh'));
  expect(mockNative.signIn).toHaveBeenCalledWith(CLIENT_ID);
  expect(fakeBackend.authStore.record?.id).toBe('g1');
  expect(
    fakeSent.find((r) => r.url === SESSION_ROUTES.google)?.options.body
  ).toEqual({ identityToken: 'g.jwt', nonce: 'n1' });
});

it('reports nothing when the sheet is cancelled', async () => {
  mockNative.signIn.mockRejectedValue(
    Object.assign(new Error('cancelled'), { code: 'cancelled' })
  );
  const onError = await renderButton();
  await fireEvent.press(await screen.findByLabelText(label));
  await waitFor(() => expect(onError).toHaveBeenLastCalledWith(null));
  expect(onError).not.toHaveBeenCalledWith(expect.any(String));
  expect(fakeSent).toHaveLength(0);
});
