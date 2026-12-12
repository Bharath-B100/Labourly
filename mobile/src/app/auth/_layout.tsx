import { Stack } from 'expo-router';
import { useSession } from '../../auth/session';
export default function AuthLayout() {
  const session = useSession((state) => state.session);
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="login" />
      </Stack.Protected>
      <Stack.Protected
        guard={
          !!session &&
          session.onboardingState !== 'COMPLETED' &&
          session.onboardingStep !== 'BROWSE_READY'
        }
      >
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
    </Stack>
  );
}
