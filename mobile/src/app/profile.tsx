import { useSession } from '../auth/session';
import ProfileEditor from '../onboarding/ProfileEditor';

export default function EditProfile() {
  const completed = useSession(
    (state) => state.session?.onboardingState === 'COMPLETED',
  );
  return <ProfileEditor editing={completed} />;
}
