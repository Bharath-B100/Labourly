import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Action } from './ui';
import { useAppLanguage } from '../hooks/useAppLanguage';
import {
  formatNetworkError,
  isConnectivityFailure,
} from '../utils/networkError';

export function FriendlyErrorBanner({
  error,
  onRetry,
  retryLabel = 'Retry',
}: {
  error: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  const { t } = useAppLanguage();
  const isNetwork = isConnectivityFailure(error);
  const formattedError = formatNetworkError(error);

  return (
    <View
      accessibilityRole="alert"
      style={{
        backgroundColor: '#FEF2F2',
        borderWidth: 1.5,
        borderColor: '#FCA5A5',
        borderRadius: 16,
        padding: 16,
        marginTop: 16,
        gap: 10,
        alignItems: 'center',
      }}
    >
      <Ionicons
        name={isNetwork ? 'cloud-offline-outline' : 'alert-circle-outline'}
        size={34}
        color="#DC2626"
      />
      {isNetwork && (
        <>
          <Text
            style={{
              fontSize: 16,
              fontWeight: '800',
              color: '#991B1B',
              textAlign: 'center',
            }}
          >
            {t('networkSlowTitle', 'Weak signal or offline')}
          </Text>
          <Text
            style={{
              fontSize: 13.5,
              fontWeight: '600',
              color: '#7F1D1D',
              textAlign: 'center',
              lineHeight: 19,
            }}
          >
            {t(
              'networkSlowBody',
              'Check your mobile data or step into open air, then tap Retry.',
            )}
          </Text>
        </>
      )}
      <Text
        style={{
          fontSize: 13,
          color: '#202326',
          textAlign: 'center',
          fontWeight: '600',
        }}
      >
        {formattedError}
      </Text>
      {onRetry && (
        <View style={{ width: '100%', marginTop: 4 }}>
          <Action label={retryLabel} variant="secondary" onPress={onRetry} />
        </View>
      )}
    </View>
  );
}

/** Shows a non-blocking hint during Render free-tier cold-start requests. */
export function RequestProgressHint({
  visible,
  message = 'Connecting to Labourly server… First startup can take up to 45 seconds.',
}: {
  visible: boolean;
  message?: string;
}) {
  if (!visible) return null;
  return (
    <Text
      accessibilityLiveRegion="polite"
      style={{ color: '#4B5563', fontSize: 13.5, lineHeight: 20 }}
    >
      {message}
    </Text>
  );
}

/** Displays connectivity/cold-start errors with Retry, or validation alerts inline. */
export function AuthErrorFeedback({
  error,
  prefix,
  onRetry,
}: {
  error: unknown;
  prefix?: string;
  onRetry: () => void;
}) {
  const formatted = formatNetworkError(error);
  if (isConnectivityFailure(error)) {
    return (
      <FriendlyErrorBanner
        error={formatted}
        retryLabel="Try again"
        onRetry={onRetry}
      />
    );
  }
  return (
    <Text accessibilityRole="alert" style={{ color: '#1F2937' }}>
      {prefix ? `${prefix} ${formatted}` : formatted}
    </Text>
  );
}
