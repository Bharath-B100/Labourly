import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Brand, palette } from './theme';

/** Session requests have no measurable percentage; show indeterminate progress. */
export function LabourlySplashScreen() {
  return (
    <View style={styles.container}>
      <Brand />
      <Text style={styles.tagline}>Skilled people. Stronger projects.</Text>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel="Restoring your session"
        accessibilityState={{ busy: true }}
        style={styles.status}
      >
        <ActivityIndicator
          size="large"
          color={palette.ink}
          accessible={false}
        />
        <Text accessibilityLiveRegion="polite" style={styles.label}>
          Loading your account…
        </Text>
        <Text style={styles.hint}>
          This may take a little longer when opening the app for the first time.
        </Text>
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: palette.white,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    gap: 24,
  },
  tagline: { color: palette.ink, fontSize: 18, textAlign: 'center' },
  status: { alignItems: 'center', gap: 16, width: '100%', maxWidth: 360 },
  label: {
    color: palette.ink,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  hint: {
    color: palette.ink,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 21,
  },
});
