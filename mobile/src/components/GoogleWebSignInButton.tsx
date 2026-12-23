import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import type { Credentials } from '../auth/credentials';
import {
  exchangeGoogleIdToken,
  GOOGLE_CLIENT_ID,
  loadGoogleIdentityScript,
  requestGoogleChallenge,
} from '../auth/google';
import { palette } from './theme';

interface GoogleWebSignInButtonProps {
  disabled?: boolean;
  onCredentials: (credentials: Credentials) => Promise<void>;
  onPendingChange: (pending: boolean) => void;
  onError: (error: Error | null) => void;
}

export function GoogleWebSignInButton({
  disabled = false,
  onCredentials,
  onPendingChange,
  onError,
}: GoogleWebSignInButtonProps) {
  const containerRef = useRef<HTMLElement | null>(null);
  const submittingRef = useRef(false);
  const callbacksRef = useRef({ onCredentials, onPendingChange, onError });
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    callbacksRef.current = { onCredentials, onPendingChange, onError };
  }, [onCredentials, onPendingChange, onError]);

  useEffect(() => {
    let active = true;
    callbacksRef.current.onError(null);
    callbacksRef.current.onPendingChange(true);

    const setup = async () => {
      try {
        const [gis, challenge] = await Promise.all([
          loadGoogleIdentityScript(),
          requestGoogleChallenge(),
        ]);
        if (!active || !containerRef.current) return;

        containerRef.current.innerHTML = '';
        gis.initialize({
          client_id: GOOGLE_CLIENT_ID,
          nonce: challenge.nonce,
          ux_mode: 'popup',
          use_fedcm_for_button: true,
          auto_select: false,
          cancel_on_tap_outside: true,
          callback: (response) => {
            if (!active || submittingRef.current) return;
            const idToken = response?.credential;
            if (!idToken) {
              callbacksRef.current.onError(
                new Error(
                  'Google did not return a sign-in token. Please retry.',
                ),
              );
              return;
            }
            submittingRef.current = true;
            callbacksRef.current.onError(null);
            callbacksRef.current.onPendingChange(true);
            void exchangeGoogleIdToken(idToken, challenge.challenge)
              .then((creds) => callbacksRef.current.onCredentials(creds))
              .catch((err: unknown) => {
                if (!active) return;
                callbacksRef.current.onError(
                  err instanceof Error
                    ? err
                    : new Error('Google sign-in failed. Please retry.'),
                );
              })
              .finally(() => {
                submittingRef.current = false;
                if (active) callbacksRef.current.onPendingChange(false);
              });
          },
        });

        const measuredWidth = Math.round(
          containerRef.current.getBoundingClientRect?.().width || 320,
        );
        const buttonWidth = Math.max(220, Math.min(360, measuredWidth));
        gis.renderButton(containerRef.current, {
          theme: 'filled_black',
          size: 'large',
          shape: 'pill',
          text: 'continue_with',
          width: buttonWidth,
          logo_alignment: 'left',
        });

        if (active) {
          setReady(true);
          setFailed(false);
          callbacksRef.current.onPendingChange(false);
        }
      } catch (err: unknown) {
        if (!active) return;
        setFailed(true);
        callbacksRef.current.onPendingChange(false);
        callbacksRef.current.onError(
          err instanceof Error
            ? err
            : new Error('Unable to start Google sign-in. Please retry.'),
        );
      }
    };

    void setup();

    return () => {
      active = false;
      callbacksRef.current.onPendingChange(false);
    };
  }, []);

  return (
    <View style={[styles.wrap, !failed && styles.wrapMinHeight]}>
      {!ready && !failed && (
        <View style={styles.loadingRow}>
          <ActivityIndicator size="small" color={palette.ink} />
          <Text style={styles.loadingText}>Preparing Google sign-in…</Text>
        </View>
      )}
      {React.createElement('div', {
        ref: containerRef,
        style: {
          display: ready ? 'flex' : 'none',
          justifyContent: 'center',
          width: '100%',
          maxWidth: 360,
          minHeight: 44,
          opacity: disabled ? 0.6 : 1,
          pointerEvents: disabled ? 'none' : 'auto',
        },
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  wrapMinHeight: {
    minHeight: 48,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 18,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  loadingText: {
    color: palette.ink,
    fontSize: 14,
    fontWeight: '600',
  },
});
