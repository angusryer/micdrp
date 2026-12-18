/** The Sign in with Google button (INV-ACCOUNT-031). */
import React from 'react';

import { googleSignInAvailable } from '../../auth/googleSignIn';
import ProviderSignInButton, {
  type ProviderButtonProps
} from './ProviderSignInButton';

export default function GoogleSignInButton(
  props: ProviderButtonProps
): React.JSX.Element | null {
  return (
    <ProviderSignInButton
      {...props}
      provider='google'
      label='Sign in with Google'
      available={googleSignInAvailable}
      background='#fff'
      foreground='#1f1f1f'
    />
  );
}
