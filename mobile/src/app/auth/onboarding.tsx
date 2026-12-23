import { useEffect, useState } from 'react';
import { hasRole, useSession } from '../../auth/session';
import {
  hydrateOnboardingPermissions,
  useOnboardingPermissionsState,
} from '../../auth/permissions';
import { LaunchScreen } from '../../components/LaunchScreen';
import { QuickRoleChoiceStep } from '../../onboarding/QuickRoleChoiceStep';
import ProfileEditor from '../../onboarding/ProfileEditor';

export default function OnboardingScreen() {
  const session = useSession((state) => state.session);
  const userId = session?.userId;
  const perms = useOnboardingPermissionsState(userId);
  const [hydratedFor, setHydratedFor] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    void hydrateOnboardingPermissions(userId).finally(() => {
      if (active) setHydratedFor(userId);
    });
    return () => {
      active = false;
    };
  }, [userId]);

  if (!session) return <LaunchScreen />;

  // Accounts that already selected a role in the classic step-by-step wizard continue straight there.
  const hasAppRole = hasRole(session, 'CUSTOMER') || hasRole(session, 'WORKER');
  if (hasAppRole) {
    return <ProfileEditor />;
  }

  if (hydratedFor !== session.userId) {
    return <LaunchScreen />;
  }

  return (
    <QuickRoleChoiceStep
      userId={session.userId}
      fullName={session.fullName}
      location={perms.location}
      initialLocationStatus={perms.locationStatus}
      initialNotificationStatus={perms.notificationStatus}
    />
  );
}
