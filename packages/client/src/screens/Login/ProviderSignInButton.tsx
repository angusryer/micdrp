/**
 * A sign-in-with-provider button (INV-ACCOUNT-027, 031).
 *
 * Renders nothing where the provider cannot work, so a bundle that reaches an
 * older build over the air shows no button that would crash. Cancelling the
 * sheet is not a failure and reports nothing.
 */
import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';

import { type IdentityProvider, useAuth } from '../../auth';
import { errorMessage } from '../../utilities/errorMessage';

export interface ProviderButtonProps {
  isDisabled: boolean;
  onError: (message: string | null) => void;
}

interface Props extends ProviderButtonProps {
  provider: IdentityProvider;
  label: string;
  available: () => boolean;
  background: string;
  foreground: string;
}

export default function ProviderSignInButton(
  props: Props
): React.JSX.Element | null {
  const { provider, label, isDisabled, onError, background, foreground } =
    props;
  const { signInWith } = useAuth();
  const [busy, setBusy] = useState(false);
  const [available] = useState(props.available);

  const onPress = useCallback(async () => {
    setBusy(true);
    onError(null);
    try {
      await signInWith(provider);
    } catch (e) {
      onError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }, [onError, provider, signInWith]);

  if (!available) {
    return null;
  }
  return (
    <View style={styles.wrap}>
      <TouchableOpacity
        style={[styles.button, { backgroundColor: background }]}
        onPress={() => void onPress()}
        disabled={isDisabled || busy}
        accessibilityRole='button'
        accessibilityLabel={label}>
        {busy ? (
          <ActivityIndicator color={foreground} />
        ) : (
          <Text style={[styles.label, { color: foreground }]}>{label}</Text>
        )}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 12 },
  button: {
    height: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#747775'
  },
  label: { fontSize: 17, fontWeight: '600' }
});
