import React from 'react';
import { useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LabourlyMyProfileScreen } from '../../components/LabourlyMyProfileScreen';
import { hasRole, useSession } from '../../auth/session';
import { apiJson } from '../../api/client';
import {
  getWhatsAppPreferences,
  updateWhatsAppOptIn,
} from '../../api/voiceAndWhatsapp';
import { useAppConfig } from '../../hooks/useAppConfig';
import { useAppLanguage } from '../../hooks/useAppLanguage';
import type { Draft } from '../../onboarding/profile';
import data from '../../location/india-cities.json';
import { indiaStates } from '../../location/indiaCities';

export default function Profile() {
  const router = useRouter();
  const { features } = useAppConfig();
  const { language } = useAppLanguage();
  const session = useSession((state) => state.session);
  const logout = useSession((state) => state.logout);
  const cache = useQueryClient();

  const whatsappPrefsQuery = useQuery({
    queryKey: ['whatsapp-preferences', session?.userId],
    queryFn: getWhatsAppPreferences,
    enabled: !!session?.userId && features.whatsappNotificationsEnabled,
    staleTime: 60_000,
  });

  const whatsappOptInMutation = useMutation({
    mutationFn: (nextOptIn: boolean) =>
      updateWhatsAppOptIn(nextOptIn, language),
    onSuccess: (updated) => {
      cache.setQueryData(['whatsapp-preferences', session?.userId], updated);
    },
  });

  const profileQuery = useQuery({
    queryKey: [
      'my-customer-profile',
      session?.userId,
      session?.onboardingState,
    ],
    queryFn: () =>
      session?.onboardingState === 'COMPLETED'
        ? apiJson<Draft>('/api/v1/profile/customer')
        : apiJson<Draft>('/api/v1/onboarding'),
    enabled: !!session?.userId,
    staleTime: 60_000,
  });

  const profileData = profileQuery.data?.data;
  const canSwitchToWorker = hasRole(session, 'WORKER');

  const handleFindWorkersInCity = (cityName: string, state: string) => {
    const normalizedCity = cityName.trim().toLowerCase();
    const normalizedState = state.trim().toLowerCase();
    const matchedState = normalizedState
      ? indiaStates.find(
          (item) =>
            item.name.toLowerCase() === normalizedState ||
            item.code.toLowerCase() === normalizedState,
        )
      : undefined;
    const candidates = data.cities.filter(
      (c) =>
        c.name.toLowerCase() === normalizedCity &&
        (!matchedState || c.stateCode === matchedState.code),
    );
    const matchedCity = candidates.length === 1 ? candidates[0] : undefined;
    if (matchedCity) {
      router.push({
        pathname: '/(customer)/discover',
        params: {
          cityId: matchedCity.id,
          stateCode: matchedCity.stateCode,
        },
      });
    } else {
      router.push('/(customer)/discover');
    }
  };

  return (
    <LabourlyMyProfileScreen
      user={{
        accountId: session?.userId,
        fullName: profileData?.fullName || session?.fullName || 'Your account',
        profilePhotoUrl: profileData?.profilePhotoUrl || null,
        phone: session?.contactPhone,
        role: 'Customer',
        // A saved contact number is not proof of verification. Labourly does
        // not send an SMS verification code during account creation.
        isPhoneVerified: false,
        city: profileData?.city || null,
        district: profileData?.district || null,
        state: profileData?.state || null,
        postalCode: profileData?.postalCode || null,
        customerType: profileData?.customerType || null,
        companyName: profileData?.companyName || null,
      }}
      role="CUSTOMER"
      canSwitchRole={canSwitchToWorker}
      otherRoleLabel="worker"
      onSwitchRole={() => {
        cache.clear();
        router.replace('/(worker)/opportunities');
      }}
      onBack={() => router.back()}
      onEdit={() =>
        router.push(
          session?.onboardingState === 'COMPLETED'
            ? {
                pathname: '/edit-profile',
                params: { role: 'CUSTOMER' },
              }
            : '/complete-profile',
        )
      }
      onLogout={async () => {
        await logout().catch(() => {});
        cache.clear();
        router.replace('/auth/login');
      }}
      onFindWorkersInCity={handleFindWorkersInCity}
      onRowPress={(key) => {
        if (key === 'support') {
          router.push('/support');
          return;
        }
        if (key === 'delete-account') {
          router.push({
            pathname: '/support',
            params: { kind: 'ACCOUNT_DELETION' },
          });
          return;
        }
        if (key === 'bookings') {
          router.push('/(customer)/bookings');
        } else if (key === 'chat') {
          router.push('/(customer)/chat');
        } else if (key === 'requirements') {
          router.push('/(customer)/requirements');
        } else if (key === 'saved-workers') {
          router.push('/(customer)/saved-workers');
        } else if (key === 'wallet') {
          router.push('/(customer)/wallet');
        } else if (key === 'notifications') {
          router.push('/notifications');
        }
      }}
      showWhatsappOptIn={features.whatsappNotificationsEnabled}
      whatsappOptIn={whatsappPrefsQuery.data?.whatsappOptIn ?? false}
      whatsappOptInBusy={whatsappOptInMutation.isPending}
      onToggleWhatsappOptIn={(next) => {
        whatsappOptInMutation.mutate(next);
      }}
    />
  );
}
