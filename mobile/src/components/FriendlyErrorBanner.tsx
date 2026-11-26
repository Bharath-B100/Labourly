import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Action } from './ui';
import { useAppLanguage } from '../hooks/useAppLanguage';

function isConnectivityError(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('network') ||
    lower.includes('offline') ||
    lower.includes('fetch') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('connect') ||
    lower.includes('502') ||
    lower.includes('503')
  );
}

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
  const isNetwork = isConnectivityError(error);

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
        {error}
      </Text>
      {onRetry && (
        <View style={{ width: '100%', marginTop: 4 }}>
          <Action label={retryLabel} variant="secondary" onPress={onRetry} />
        </View>
      )}
    </View>
  );
}
