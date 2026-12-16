import React, { useState } from 'react';
import { Alert, Share } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { LabourlyMyProfileScreen } from '../../components/LabourlyMyProfileScreen';
import { hasRole, useSession } from '../../auth/session';
import { apiJson } from '../../api/client';
import { getMyBookings } from '../../api/quotations';
import {
  getMyBlockedDates,
  setMyDateAvailability,
} from '../../api/availability';
import { getWorkerRatingSummary } from '../../api/reviews';
import {
  getMyVerificationStatus,
  requestMyVerificationReview,
} from '../../api/verification';
import { getRegularCustomers } from '../../api/crew';
import {
  getWhatsAppPreferences,
  updateWhatsAppOptIn,
} from '../../api/voiceAndWhatsapp';
import { useAppConfig } from '../../hooks/useAppConfig';
import { useAppLanguage } from '../../hooks/useAppLanguage';
import type { Draft } from '../../onboarding/profile';

export default function WorkerProfile() {
  const router = useRouter();
  const { features } = useAppConfig();
  const { language } = useAppLanguage();
  const session = useSession((state) => state.session);
  const logout = useSession((state) => state.logout);
  const cache = useQueryClient();
  const [optimisticAvailability, setOptimisticAvailability] = useState<
    string | null
  >(null);

  const profileQuery = useQuery({
    queryKey: ['my-worker-profile', session?.userId, session?.onboardingState],
    queryFn: () =>
      session?.onboardingState === 'COMPLETED'
        ? apiJson<Draft>('/api/v1/profile/worker')
        : apiJson<Draft>('/api/v1/onboarding'),
    enabled: !!session?.userId,
    staleTime: 60_000,
  });

  const bookingsQuery = useQuery({
    queryKey: ['my-bookings', session?.userId],
    queryFn: getMyBookings,
    enabled: !!session?.userId,
    staleTime: 60_000,
  });

  const busyDatesQuery = useQuery({
    queryKey: ['worker-busy-dates', session?.userId],
    queryFn: getMyBlockedDates,
    enabled: !!session?.userId,
    staleTime: 60_000,
  });

  const ratingQuery = useQuery({
    queryKey: ['worker-my-rating', session?.userId],
    queryFn: () => getWorkerRatingSummary(session!.userId),
    enabled: !!session?.userId,
    staleTime: 60_000,
  });

  const verificationQuery = useQuery({
    queryKey: ['worker-my-verification', session?.userId],
    queryFn: getMyVerificationStatus,
    enabled: !!session?.userId,
    staleTime: 60_000,
  });

  const regularCustomersQuery = useQuery({
    queryKey: ['worker-regular-customers', session?.userId],
    queryFn: getRegularCustomers,
    enabled: !!session?.userId && features.myCrewEnabled,
    staleTime: 60_000,
  });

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

  const verificationMutation = useMutation({
    mutationFn: requestMyVerificationReview,
    onSuccess: async () => {
      await cache.invalidateQueries({
        queryKey: ['worker-my-verification', session?.userId],
      });
      Alert.alert(
        'Review Requested',
        'Your worker profile has been submitted to the Labourly admin queue.',
      );
    },
    onError: (err: unknown) => {
      Alert.alert(
        'Could not submit request',
        err instanceof Error ? err.message : 'Please try again.',
      );
    },
  });

  const [updatingBlockedDate, setUpdatingBlockedDate] = useState<string | null>(
    null,
  );

  const busyDateMutation = useMutation({
    mutationFn: async ({
      dateIso,
      makeAvailable,
    }: {
      dateIso: string;
      makeAvailable: boolean;
    }) => {
      setUpdatingBlockedDate(dateIso);
      await setMyDateAvailability(dateIso, makeAvailable);
    },
    onSuccess: async () => {
      await cache.invalidateQueries({
        queryKey: ['worker-busy-dates', session?.userId],
      });
      setUpdatingBlockedDate(null);
    },
    onError: (err: unknown) => {
      setUpdatingBlockedDate(null);
      Alert.alert(
        'Could not update calendar',
        err instanceof Error ? err.message : 'Please try again.',
      );
    },
  });

  const profileData = profileQuery.data?.data;
  const canSwitchToCustomer = hasRole(session, 'CUSTOMER');

  const currentAvailability =
    optimisticAvailability ?? profileData?.availability ?? 'AVAILABLE';

  const availabilityMutation = useMutation({
    mutationFn: async (next: 'AVAILABLE' | 'BUSY') => {
      if (!profileData) {
        throw new Error(
          'Complete your worker profile first before switching availability.',
        );
      }
      await apiJson('/api/v1/profile/worker', {
        method: 'POST',
        body: JSON.stringify({
          ...profileData,
          availability: next,
        }),
      });
      return next;
    },
    onMutate: (next) => {
      setOptimisticAvailability(next);
    },
    onSuccess: async () => {
      await cache.invalidateQueries({
        queryKey: ['my-worker-profile', session?.userId],
      });
      setOptimisticAvailability(null);
    },
    onError: (err: any) => {
      setOptimisticAvailability(null);
      Alert.alert(
        'Could not update availability',
        err?.message ?? 'Please check your connection and try again.',
      );
    },
  });

  const bookings = bookingsQuery.data ?? [];
  const completedBookings = bookings.filter((b) => b.status === 'COMPLETED');
  const activeBookings = bookings.filter(
    (b) => b.status === 'CONFIRMED' || b.status === 'IN_PROGRESS',
  );
  const totalEarned = completedBookings.reduce(
    (sum, b) => sum + (Number(b.amount) || 0),
    0,
  );

  const handleShareProfile = async () => {
    const name =
      profileData?.fullName || session?.fullName || 'Labourly Worker';
    const location = [
      profileData?.city,
      profileData?.district,
      profileData?.state,
    ]
      .filter(Boolean)
      .join(', ');
    const experienceLine =
      typeof profileData?.experienceYears === 'number'
        ? `${profileData.experienceYears} years experience`
        : null;
    const statusLine = !profileData
      ? 'Availability not listed'
      : currentAvailability === 'BUSY'
        ? 'Currently busy on a project'
        : 'Available for work now';

    const hasApprovedVerification =
      verificationQuery.data?.status === 'APPROVED';
    const message = [
      `🔨 ${name} — ${hasApprovedVerification ? 'Verified Worker' : 'Worker'} on Labourly`,
      location ? `📍 Service Area: ${location}` : null,
      experienceLine ? `⭐ ${experienceLine}` : null,
      `✅ Status: ${statusLine}`,
      '',
      'View my Labourly profile for service details and current availability.',
    ]
      .filter((line) => line !== null)
      .join('\n');

    try {
      await Share.share({ message });
    } catch {
      // user cancelled or share unavailable
    }
  };

  return (
    <LabourlyMyProfileScreen
      user={{
        accountId: session?.userId,
        fullName:
          profileData?.fullName || session?.fullName || 'Worker account',
        profilePhotoUrl: profileData?.profilePhotoUrl || null,
        phone: session?.contactPhone,
        role: 'Worker',
        // Contact details are not verified because SMS verification is not
        // part of the current signup flow.
        isPhoneVerified: false,
        city: profileData?.city || null,
        district: profileData?.district || null,
        state: profileData?.state || null,
        postalCode: profileData?.postalCode || null,
        workerType: profileData?.workerType || null,
        experienceYears: profileData?.experienceYears ?? null,
        availability: currentAvailability,
      }}
      role="WORKER"
      canSwitchRole={canSwitchToCustomer}
      otherRoleLabel="customer"
      onToggleAvailability={(next) => {
        availabilityMutation.mutate(next);
      }}
      availabilityUpdating={availabilityMutation.isPending}
      blockedDates={(busyDatesQuery.data ?? []).map((slot) => slot.date)}
      updatingBlockedDate={updatingBlockedDate}
      onToggleBlockedDate={(dateIso, makeAvailable) => {
        busyDateMutation.mutate({ dateIso, makeAvailable });
      }}
      earningsSummary={{
        completedCount: completedBookings.length,
        activeCount: activeBookings.length,
        totalEarned,
      }}
      workerRating={
        ratingQuery.data
          ? {
              averageRating: ratingQuery.data.averageRating,
              reviewCount: ratingQuery.data.reviewCount,
              recentReviews: ratingQuery.data.recentReviews,
            }
          : undefined
      }
      verificationStatus={verificationQuery.data?.status ?? 'NOT_SUBMITTED'}
      requestingVerification={verificationMutation.isPending}
      onRequestVerification={() => verificationMutation.mutate()}
      onShareProfile={handleShareProfile}
      onSwitchRole={() => {
        cache.clear();
        router.replace('/(customer)/home');
      }}
      onBack={() => router.back()}
      onEdit={() =>
        router.push(
          session?.onboardingState === 'COMPLETED'
            ? {
                pathname: '/edit-profile',
                params: { role: 'WORKER' },
              }
            : '/complete-profile',
        )
      }
      onLogout={async () => {
        await logout().catch(() => {});
        cache.clear();
        router.replace('/auth/login');
      }}
      onRowPress={(key) => {
        if (key === 'passport') {
          router.push('/(worker)/passport');
          return;
        }
        if (key === 'crew-team') {
          router.push('/(worker)/crew-team');
          return;
        }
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
        if (key === 'service-areas') {
          router.push({
            pathname: '/edit-profile',
            params: { role: 'WORKER' },
          });
        } else if (key === 'bookings') {
          router.push('/(worker)/bookings');
        } else if (key === 'chat') {
          router.push('/(worker)/chat');
        } else if (key === 'notifications') {
          router.push('/notifications');
        }
      }}
      showPassportRow={features.workPassportEnabled}
      showCrewTeamRow={features.crewLeadEnabled}
      showWhatsappOptIn={features.whatsappNotificationsEnabled}
      whatsappOptIn={whatsappPrefsQuery.data?.whatsappOptIn ?? false}
      whatsappOptInBusy={whatsappOptInMutation.isPending}
      onToggleWhatsappOptIn={(next) => {
        whatsappOptInMutation.mutate(next);
      }}
      regularCustomers={regularCustomersQuery.data ?? []}
    />
  );
}
