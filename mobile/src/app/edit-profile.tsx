import { useLocalSearchParams } from 'expo-router';
import { useSession } from '../auth/session';
import ProfileEditor from '../onboarding/ProfileEditor';

export default function EditProfile() {
  const { role } = useLocalSearchParams<{ role?: string }>();
  const completed = useSession(
    (state) => state.session?.onboardingState === 'COMPLETED',
  );
  if (!completed) {
    return <ProfileEditor />;
  }
  return <ProfileEditor editing requestedRole={role} />;
}
