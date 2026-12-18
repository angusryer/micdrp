/** The Sign in with Apple button (INV-ACCOUNT-027). */
import React from 'react';

import { appleSignInAvailable } from '../../auth/appleSignIn';
import ProviderSignInButton, {
  type ProviderButtonProps
} from './ProviderSignInButton';

export default function AppleSignInButton(
  props: ProviderButtonProps
): React.JSX.Element | null {
  return (
    <ProviderSignInButton
      {...props}
      provider='apple'
      label=' Sign in with Apple'
      available={appleSignInAvailable}
      background='#000'
      foreground='#fff'
    />
  );
}
