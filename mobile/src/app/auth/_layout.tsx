import { Stack } from 'expo-router';
import { useSession } from '../../auth/session';
export default function AuthLayout() {
  const session = useSession((state) => state.session);
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={!session}>
        <Stack.Screen name="login" />
        <Stack.Screen
          name="phone-login"
          options={{ headerShown: true, title: 'Phone sign-in' }}
        />
        <Stack.Screen
          name="verify"
          options={{ headerShown: true, title: 'Verify your number' }}
        />
      </Stack.Protected>
      <Stack.Protected
        guard={!!session && session.onboardingState !== 'COMPLETED'}
      >
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
    </Stack>
  );
}
