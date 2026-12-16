import * as Linking from 'expo-linking';
import { useState } from 'react';
import {
  Alert,
  Image,
  Share,
  Text,
  View,
  Modal,
  ScrollView,
  StyleSheet,
  TextInput,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Screen, AnimatedPressable } from './ui';
import { ChatHeaderButton } from './ChatHeaderButton';
import { WorkerBusyCalendar } from './WorkerBusyCalendar';
import { openLegalDocument } from '../utils/legalLinks';
import { resolveMediaUrl } from '../api/media';
import { useAppLanguage, SupportedLanguage } from '../hooks/useAppLanguage';

export interface ProfileUserData {
  accountId?: string | null;
  fullName?: string | null;
  profilePhotoUrl?: string | null;
  phone?: string | null;
  role?: string;
  isPhoneVerified?: boolean;
  city?: string | null;
  district?: string | null;
  state?: string | null;
  postalCode?: string | null;
  customerType?: string | null;
  companyName?: string | null;
  workerType?: string | null;
  tradeName?: string | null;
  experienceYears?: number | null;
  availability?: string | null;
}

export interface WorkerEarningsSummary {
  completedCount: number;
  activeCount: number;
  totalEarned: number;
}

export interface WorkerRatingCardData {
  averageRating: number | null;
  reviewCount: number;
  recentReviews: {
    id: string;
    reviewerName: string;
    rating: number;
    comment?: string | null;
  }[];
}

export interface LabourlyMyProfileScreenProps {
  user?: ProfileUserData;
  role?: 'CUSTOMER' | 'WORKER';
  canSwitchRole?: boolean;
  otherRoleLabel?: string;
  onSwitchRole?: () => void;
  onBack?: () => void;
  onEdit?: () => void;
  onLogout?: () => void | Promise<void>;
  onRowPress?: (key: string) => void;
  onFindWorkersInCity?: (city: string, state: string) => void;
  onToggleAvailability?: (next: 'AVAILABLE' | 'BUSY') => void | Promise<void>;
  availabilityUpdating?: boolean;
  blockedDates?: string[];
  updatingBlockedDate?: string | null;
  onToggleBlockedDate?: (dateIso: string, makeAvailable: boolean) => void;
  earningsSummary?: WorkerEarningsSummary;
  workerRating?: WorkerRatingCardData;
  verificationStatus?: 'NOT_SUBMITTED' | 'PENDING' | 'APPROVED' | 'REJECTED';
  requestingVerification?: boolean;
  onRequestVerification?: () => void;
  onShareProfile?: () => void | Promise<void>;
  showPassportRow?: boolean;
  showCrewTeamRow?: boolean;
  showWhatsappOptIn?: boolean;
  whatsappOptIn?: boolean;
  whatsappOptInBusy?: boolean;
  onToggleWhatsappOptIn?: (nextOptIn: boolean) => void | Promise<void>;
  regularCustomers?: {
    customerId: string;
    maskedCustomerName: string;
    cityLabel: string;
    completedBookingsCount: number;
  }[];
}

type ModalType =
  | 'KYC'
  | 'LANGUAGE'
  | 'COUNTRY'
  | 'NOTIFICATIONS'
  | 'SUPPORT'
  | 'PRIVACY'
  | 'TERMS'
  | null;

const LANGUAGE_OPTIONS = [
  { id: 'en', name: 'English', nativeName: 'English', region: 'Default' },
  { id: 'ta', name: 'Tamil', nativeName: 'தமிழ்', region: 'Tamil Nadu' },
  { id: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', region: 'Karnataka' },
  { id: 'hi', name: 'Hindi', nativeName: 'हिंदी', region: 'India' },
] as const;

export function LabourlyMyProfileScreen({
  user,
  role = 'CUSTOMER',
  canSwitchRole = false,
  otherRoleLabel = 'worker',
  onSwitchRole,
  onEdit,
  onLogout,
  onRowPress,
  onFindWorkersInCity,
  onToggleAvailability,
  availabilityUpdating = false,
  blockedDates = [],
  updatingBlockedDate = null,
  onToggleBlockedDate,
  earningsSummary,
  workerRating,
  verificationStatus,
  requestingVerification = false,
  onRequestVerification,
  onShareProfile,
  showPassportRow = false,
  showCrewTeamRow = false,
  showWhatsappOptIn = false,
  whatsappOptIn = false,
  whatsappOptInBusy = false,
  onToggleWhatsappOptIn,
  regularCustomers = [],
}: LabourlyMyProfileScreenProps) {
  const { language, setLanguage, t } = useAppLanguage();
  const [supportStatus, setSupportStatus] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [activeModal, setActiveModal] = useState<ModalType>(null);
  const [languageQuery, setLanguageQuery] = useState('');
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
  const selectedLanguage =
    LANGUAGE_OPTIONS.find((item) => item.id === language)?.name ?? 'English';

  const locationString = [user?.city, user?.district, user?.state]
    .filter(Boolean)
    .join(', ');
  const locationCardContent = (
    <>
      <View style={styles.locationHeaderRow}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="location" size={18} color="#B45309" />
          <Text style={styles.locationHeaderLabel}>
            REGISTERED WORK LOCATION
          </Text>
        </View>
        {onEdit && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text style={styles.locationEditText}>Edit</Text>
            <Ionicons name="create-outline" size={16} color="#92400E" />
          </View>
        )}
      </View>
      <Text style={styles.locationTitle}>{locationString}</Text>
      {user?.postalCode ? (
        <Text style={styles.locationPin}>PIN Code: {user.postalCode}</Text>
      ) : null}
      {onEdit && (
        <Text style={styles.locationEditHint}>
          Tap to update your profile location
        </Text>
      )}
    </>
  );

  const isVerified = user?.isPhoneVerified === true;
  const userInitial = user?.fullName?.trim().charAt(0).toUpperCase() || 'L';

  const handleRowClick = (key: string, defaultAction: () => void) => {
    if (key === 'notifications') setActiveModal('NOTIFICATIONS');
    else defaultAction();
  };

  const confirmLogout = () => {
    if (!onLogout || busy) return;
    Alert.alert('Log out?', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log Out',
        style: 'destructive',
        onPress: () => {
          setBusy(true);
          void Promise.resolve()
            .then(() => onLogout())
            .catch(() =>
              setNotice('Sign out could not be completed. Please try again.'),
            )
            .finally(() => setBusy(false));
        },
      },
    ]);
  };

  const confirmDeletionRequest = () => {
    Alert.alert(
      'Request account deletion?',
      'This opens a deletion request for support to review. Your account is not deleted immediately, and some booking or dispute records may need to be retained.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          style: 'destructive',
          onPress: () => onRowPress?.('delete-account'),
        },
      ],
    );
  };

  /**
   * Renders a single horizontal row guaranteed not to wrap vertically.
   * Icon on left, Title & optional subtitle in center, optional right value + chevron on right.
   */
  const renderRow = (
    label: string,
    icon: React.ComponentProps<typeof Ionicons>['name'],
    action: () => void,
    options?: {
      subtitle?: string;
      rightValue?: string;
      rightValueColor?: string;
      isLast?: boolean;
      tone?: 'default' | 'danger';
    },
  ) => {
    const isLast = options?.isLast ?? false;
    const isDanger = options?.tone === 'danger';
    return (
      <AnimatedPressable
        key={label}
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={action}
        style={({ pressed }) => [
          styles.rowPressable,
          isLast && styles.rowPressableLast,
          pressed && styles.rowPressablePressed,
        ]}
      >
        <View style={styles.rowInnerContainer}>
          {/* Left Warm Yellow Icon Bubble */}
          <View
            style={[styles.iconCircle, isDanger && styles.dangerIconCircle]}
          >
            <Ionicons
              name={icon}
              size={20}
              color={isDanger ? '#B42318' : '#202326'}
            />
          </View>

          {/* Middle Title & Subtitle */}
          <View style={styles.rowTextContainer}>
            <Text
              numberOfLines={1}
              style={[styles.rowLabel, isDanger && styles.dangerRowLabel]}
            >
              {label}
            </Text>
            {options?.subtitle ? (
              <Text numberOfLines={1} style={styles.rowSubtitle}>
                {options.subtitle}
              </Text>
            ) : null}
          </View>

          {/* Optional Right Value (e.g. 'Verified', 'English', 'India') */}
          {options?.rightValue ? (
            <Text
              style={[
                styles.rowRightValue,
                options.rightValueColor
                  ? { color: options.rightValueColor, fontWeight: '700' }
                  : null,
              ]}
            >
              {options.rightValue}
            </Text>
          ) : null}

          {/* Chevron on Far Right */}
          <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
        </View>
      </AnimatedPressable>
    );
  };

  return (
    <Screen branded={false}>
      {/* Top Header with Title and Top-Right Edit + Chat Buttons */}
      <View style={styles.headerRow}>
        <Text accessibilityRole="header" style={styles.headerTitle}>
          My Profile
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Edit profile"
            onPress={() => onEdit?.()}
            style={({ pressed }) => [
              styles.editHeaderButton,
              pressed && styles.editHeaderButtonPressed,
            ]}
          >
            <Ionicons name="create-outline" size={22} color="#202326" />
          </AnimatedPressable>
          <ChatHeaderButton
            role={role}
            onPress={onRowPress ? () => onRowPress('chat') : undefined}
          />
        </View>
      </View>

      {/* Main Profile Info Card with Labourly Yellow Identity */}
      <View style={styles.profileCard}>
        <View style={styles.profileHeroRow}>
          {/* Circular Safety Yellow Avatar */}
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarInitialText}>{userInitial}</Text>
            {!!resolveMediaUrl(user?.profilePhotoUrl) &&
              failedAvatarUrl !== user?.profilePhotoUrl && (
                <Image
                  source={{ uri: resolveMediaUrl(user?.profilePhotoUrl)! }}
                  accessibilityLabel="Profile photo"
                  onError={() =>
                    setFailedAvatarUrl(user?.profilePhotoUrl ?? null)
                  }
                  style={styles.avatarImage}
                />
              )}
          </View>

          {/* Profile Details Column */}
          <View style={styles.profileMetaColumn}>
            <Text style={styles.profileName}>
              {user?.fullName ||
                (role === 'WORKER' ? 'Worker account' : 'Your account')}
            </Text>
            <Text style={styles.profileRole}>
              {user?.role || (role === 'WORKER' ? 'Contractor' : 'Customer')}
              {user?.customerType ? ` · ${user.customerType}` : ''}
              {user?.workerType ? ` (${user.workerType})` : ''}
              {user?.tradeName ? ` · ${user.tradeName}` : ''}
            </Text>
            {isVerified ? (
              <View style={styles.verifiedBadge}>
                <Ionicons name="checkmark-circle" size={14} color="#16A34A" />
                <Text style={styles.verifiedBadgeText}>Phone verified</Text>
              </View>
            ) : (
              <View style={styles.unverifiedBadge}>
                <Ionicons name="ellipse-outline" size={14} color="#64748B" />
                <Text style={styles.unverifiedBadgeText}>
                  Phone not verified
                </Text>
              </View>
            )}
          </View>
        </View>

        {user?.companyName ? (
          <View style={styles.companyBanner}>
            <Ionicons name="business-outline" size={18} color="#B45309" />
            <Text style={styles.companyBannerText}>{user.companyName}</Text>
          </View>
        ) : null}

        {/* Registered Work Location Banner */}
        {locationString ? (
          onEdit ? (
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Edit registered work location"
              onPress={onEdit}
              style={({ pressed }) => [
                styles.locationBanner,
                pressed && styles.rowPressablePressed,
              ]}
            >
              {locationCardContent}
            </AnimatedPressable>
          ) : (
            <View style={styles.locationBanner}>{locationCardContent}</View>
          )
        ) : null}

        {role === 'CUSTOMER' && user?.city && onFindWorkersInCity && (
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel={`Find workers in ${user.city}`}
            onPress={() => onFindWorkersInCity(user.city!, user.state || '')}
            style={({ pressed }) => [
              styles.findWorkersButton,
              pressed && { opacity: 0.9 },
            ]}
          >
            <Ionicons name="search" size={16} color="#202326" />
            <Text style={styles.findWorkersButtonText}>
              Find workers in {user.city}
            </Text>
          </AnimatedPressable>
        )}

        {user?.isPhoneVerified === true && (
          <Text style={styles.phoneVerifiedNote}>
            Phone verified · not identity verification
          </Text>
        )}
      </View>

      {/* Worker Quick Dashboard: Shop Shutter Availability + Busy Calendar + Earnings Notebook + WhatsApp Share */}
      {role === 'WORKER' &&
        (onToggleAvailability ||
          onToggleBlockedDate ||
          earningsSummary ||
          onShareProfile) && (
          <View style={{ gap: 12, marginBottom: 16 }}>
            {/* 1. One-Tap Available / Busy Switch */}
            {onToggleAvailability && (
              <AnimatedPressable
                accessibilityRole="switch"
                accessibilityLabel="Toggle daily work availability"
                accessibilityState={{
                  checked: user?.availability !== 'BUSY',
                  disabled: availabilityUpdating,
                }}
                disabled={availabilityUpdating}
                onPress={() => {
                  const isCurrentlyAvailable = user?.availability !== 'BUSY';
                  void onToggleAvailability(
                    isCurrentlyAvailable ? 'BUSY' : 'AVAILABLE',
                  );
                }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  minHeight: 62,
                  paddingHorizontal: 16,
                  paddingVertical: 12,
                  borderRadius: 16,
                  borderWidth: 2,
                  borderColor:
                    user?.availability === 'BUSY' ? '#DC2626' : '#16A34A',
                  backgroundColor:
                    user?.availability === 'BUSY' ? '#FEF2F2' : '#ECFDF5',
                  opacity: availabilityUpdating ? 0.65 : 1,
                  gap: 12,
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    flex: 1,
                  }}
                >
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 20,
                      backgroundColor:
                        user?.availability === 'BUSY' ? '#DC2626' : '#16A34A',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons
                      name={
                        user?.availability === 'BUSY'
                          ? 'close-circle'
                          : 'checkmark-circle'
                      }
                      size={24}
                      color="#FFFFFF"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text
                      style={{
                        fontSize: 16,
                        fontWeight: '800',
                        color:
                          user?.availability === 'BUSY' ? '#991B1B' : '#065F46',
                      }}
                    >
                      {user?.availability === 'BUSY'
                        ? `🔴 ${t('busyToday', 'Busy Today')}`
                        : `🟢 ${t('availableToday', 'Available for Work')}`}
                    </Text>
                    <Text
                      style={{
                        fontSize: 12.5,
                        fontWeight: '600',
                        color: '#374151',
                      }}
                    >
                      {availabilityUpdating
                        ? 'Updating status...'
                        : user?.availability === 'BUSY'
                          ? 'Tap to mark yourself available for new jobs'
                          : 'Tap to switch to Busy when on another site'}
                    </Text>
                  </View>
                </View>
                <View
                  style={{
                    backgroundColor: '#FFFFFF',
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: '#D1D5DB',
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '800',
                      color: '#202326',
                    }}
                  >
                    {user?.availability === 'BUSY' ? 'OFF' : 'ON'}
                  </Text>
                </View>
              </AnimatedPressable>
            )}

            {/* 1b. 14-Day Busy-Date Calendar */}
            {onToggleBlockedDate && (
              <WorkerBusyCalendar
                blockedDates={blockedDates}
                updatingDate={updatingBlockedDate}
                onToggleDate={onToggleBlockedDate}
              />
            )}

            {/* 2. Pocket Earnings Notebook Card */}
            {earningsSummary && (
              <View
                style={{
                  backgroundColor: '#FFFFFF',
                  borderColor: '#D1D5DB',
                  borderWidth: 1.5,
                  borderRadius: 16,
                  padding: 16,
                  gap: 12,
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <Text
                    style={{
                      fontSize: 15.5,
                      fontWeight: '800',
                      color: '#202326',
                    }}
                  >
                    📓 {t('myEarnings', 'My Earnings Notebook')}
                  </Text>
                  <Ionicons name="wallet-outline" size={20} color="#202326" />
                </View>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View
                    style={{
                      flex: 1,
                      backgroundColor: '#FFFBEB',
                      borderRadius: 12,
                      padding: 12,
                      borderWidth: 1,
                      borderColor: '#FDE68A',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: '#78350F',
                      }}
                    >
                      {t('totalEarned', 'Total Earned')}
                    </Text>
                    <Text
                      style={{
                        fontSize: 20,
                        fontWeight: '800',
                        color: '#202326',
                        marginTop: 2,
                      }}
                    >
                      ₹{earningsSummary.totalEarned.toLocaleString('en-IN')}
                    </Text>
                  </View>
                  <View
                    style={{
                      flex: 1,
                      backgroundColor: '#ECFDF5',
                      borderRadius: 12,
                      padding: 12,
                      borderWidth: 1,
                      borderColor: '#A7F3D0',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: '#065F46',
                      }}
                    >
                      {t('jobsCompleted', 'Jobs Done')}
                    </Text>
                    <Text
                      style={{
                        fontSize: 20,
                        fontWeight: '800',
                        color: '#202326',
                        marginTop: 2,
                      }}
                    >
                      {earningsSummary.completedCount}
                    </Text>
                  </View>
                  <View
                    style={{
                      flex: 1,
                      backgroundColor: '#EFF6FF',
                      borderRadius: 12,
                      padding: 12,
                      borderWidth: 1,
                      borderColor: '#BFDBFE',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: '700',
                        color: '#1E40AF',
                      }}
                    >
                      {t('activeJobs', 'Active Jobs')}
                    </Text>
                    <Text
                      style={{
                        fontSize: 20,
                        fontWeight: '800',
                        color: '#202326',
                        marginTop: 2,
                      }}
                    >
                      {earningsSummary.activeCount}
                    </Text>
                  </View>
                </View>
              </View>
            )}

            {/* 2b. Worker's Own Rating & Recent Reviews */}
            {workerRating && (
              <View
                style={{
                  backgroundColor: '#FFFFFF',
                  borderColor: '#D1D5DB',
                  borderWidth: 1.5,
                  borderRadius: 16,
                  padding: 16,
                  gap: 8,
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <Text
                    style={{
                      fontSize: 15.5,
                      fontWeight: '800',
                      color: '#202326',
                    }}
                  >
                    ⭐ {t('myRating', 'My Customer Rating')}
                  </Text>
                  <Text
                    style={{
                      fontSize: 15,
                      fontWeight: '800',
                      color: '#B45309',
                    }}
                  >
                    {workerRating.averageRating != null &&
                    workerRating.reviewCount > 0
                      ? `${workerRating.averageRating.toFixed(1)} / 5 (${workerRating.reviewCount})`
                      : 'No reviews yet'}
                  </Text>
                </View>
                {workerRating.recentReviews.slice(0, 2).map((rev) => (
                  <View
                    key={rev.id}
                    style={{
                      backgroundColor: '#F9FAFB',
                      borderRadius: 10,
                      padding: 10,
                      borderWidth: 1,
                      borderColor: '#E5E7EB',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: '700',
                        color: '#202326',
                      }}
                    >
                      {rev.reviewerName} ·{' '}
                      {'⭐'.repeat(Math.max(1, rev.rating))}
                    </Text>
                    {rev.comment ? (
                      <Text
                        style={{
                          fontSize: 12.5,
                          color: '#4B5563',
                          marginTop: 2,
                        }}
                      >
                        “{rev.comment}”
                      </Text>
                    ) : null}
                  </View>
                ))}
              </View>
            )}

            {/* 2c. Admin Profile Review / Verification Request Card */}
            {onRequestVerification && (
              <View
                style={{
                  backgroundColor: '#FFFFFF',
                  borderColor: '#D1D5DB',
                  borderWidth: 1.5,
                  borderRadius: 16,
                  padding: 16,
                  gap: 10,
                }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <Text
                    style={{
                      fontSize: 15.5,
                      fontWeight: '800',
                      color: '#202326',
                    }}
                  >
                    🛡️ {t('profileReview', 'Profile Review Status')}
                  </Text>
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '800',
                      color:
                        verificationStatus === 'APPROVED'
                          ? '#15803D'
                          : verificationStatus === 'PENDING'
                            ? '#B45309'
                            : '#475569',
                    }}
                  >
                    {verificationStatus ?? 'NOT_SUBMITTED'}
                  </Text>
                </View>
                {verificationStatus === 'APPROVED' ? (
                  <Text style={{ fontSize: 12.5, color: '#15803D' }}>
                    Your worker profile review has been approved by Labourly
                    Ops.
                  </Text>
                ) : verificationStatus === 'PENDING' ? (
                  <Text style={{ fontSize: 12.5, color: '#92400E' }}>
                    Your profile review request is in the admin verification
                    queue.
                  </Text>
                ) : (
                  <AnimatedPressable
                    accessibilityRole="button"
                    accessibilityLabel="Request Admin Review"
                    disabled={requestingVerification}
                    onPress={onRequestVerification}
                    style={{
                      minHeight: 46,
                      borderRadius: 12,
                      backgroundColor: '#FFCC25',
                      alignItems: 'center',
                      justifyContent: 'center',
                      opacity: requestingVerification ? 0.6 : 1,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 14,
                        fontWeight: '800',
                        color: '#202326',
                      }}
                    >
                      {requestingVerification
                        ? 'Submitting...'
                        : `🛡️ ${t('requestReview', 'Request Admin Review')}`}
                    </Text>
                  </AnimatedPressable>
                )}
              </View>
            )}

            {/* 3. Share My Worker Card (WhatsApp / Native Share Sheet) */}
            {onShareProfile && (
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="Share My Worker Card"
                onPress={() => void onShareProfile()}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  minHeight: 52,
                  borderRadius: 14,
                  backgroundColor: '#25D366',
                  paddingHorizontal: 16,
                }}
              >
                <Ionicons name="share-social" size={20} color="#FFFFFF" />
                <Text
                  style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 15 }}
                >
                  📤 {t('shareWorkerCard', 'Share My Worker Card')}
                </Text>
              </AnimatedPressable>
            )}
          </View>
        )}

      {/* Activity & Work Navigation Card */}
      {role === 'WORKER' && regularCustomers.length > 0 && (
        <View
          style={{
            backgroundColor: '#FFFFFF',
            borderColor: '#D1D5DB',
            borderWidth: 1.5,
            borderRadius: 16,
            padding: 16,
            marginBottom: 14,
            gap: 8,
          }}
        >
          <Text style={{ fontSize: 15.5, fontWeight: '800', color: '#202326' }}>
            🤝 {t('regularCustomersTitle', 'Regular Customers')} (
            {regularCustomers.length})
          </Text>
          {regularCustomers.slice(0, 4).map((rc) => (
            <View
              key={rc.customerId}
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                paddingVertical: 4,
              }}
            >
              <Text
                style={{ fontSize: 13.5, fontWeight: '700', color: '#202326' }}
              >
                {rc.maskedCustomerName} ({rc.cityLabel})
              </Text>
              <Text
                style={{ fontSize: 13, fontWeight: '800', color: '#065F46' }}
              >
                {rc.completedBookingsCount} jobs
              </Text>
            </View>
          ))}
        </View>
      )}

      <Text style={styles.sectionHeader}>Activity & Work</Text>
      <View style={styles.menuCard}>
        {renderRow(
          'My bookings',
          'briefcase-outline',
          () => onRowPress?.('bookings'),
          { subtitle: 'Your confirmed and upcoming work' },
        )}
        {role === 'CUSTOMER' ? (
          <>
            {renderRow(
              'My jobs and quotations',
              'document-text-outline',
              () => onRowPress?.('requirements'),
              { subtitle: 'Track your posted jobs and quotes' },
            )}
            {renderRow(
              'Saved Workers',
              'heart-outline',
              () => onRowPress?.('saved-workers'),
              { subtitle: 'Workers you may want to hire again', isLast: true },
            )}
          </>
        ) : (
          <>
            {showPassportRow &&
              renderRow(
                t('workPassport', 'Verified Work Passport'),
                'ribbon-outline',
                () => onRowPress?.('passport'),
                { subtitle: t('shareQrPassport', 'Public QR Work Card') },
              )}
            {showCrewTeamRow &&
              renderRow(
                t('crewTeamTitle', 'Crew Team & Splits (Mestri)'),
                'people-outline',
                () => onRowPress?.('crew-team'),
                {
                  subtitle: t(
                    'myCrewEarnings',
                    'My Earnings from Mestri Teams',
                  ),
                },
              )}
            {renderRow(
              'Service areas and availability',
              'location-outline',
              () => onRowPress?.('service-areas'),
              { isLast: !canSwitchRole },
            )}
          </>
        )}
        {canSwitchRole &&
          onSwitchRole &&
          renderRow(
            `Switch to ${otherRoleLabel}`,
            'swap-horizontal-outline',
            onSwitchRole,
            { isLast: true },
          )}
      </View>

      <Text style={styles.sectionHeader}>Account & security</Text>
      <View style={styles.menuCard}>
        {role === 'WORKER' &&
          user?.accountId &&
          renderRow(
            'Share worker account ID',
            'share-outline',
            () => void Share.share({ message: user.accountId ?? '' }),
            {
              rightValue: 'For crew invites',
              rightValueColor: '#64748B',
            },
          )}
        {renderRow(
          'KYC Verification',
          'shield-checkmark-outline',
          () => {
            setNotice(
              'Identity verification is not available yet. Phone verification does not establish KYC. Do not submit identity documents here.',
            );
            setActiveModal('KYC');
          },
          {
            rightValue: 'Not available yet',
            rightValueColor: '#64748B',
          },
        )}
        {renderRow(
          'Language',
          'language-outline',
          () => {
            setLanguageQuery('');
            setNotice(
              selectedLanguage === 'English'
                ? 'Select your preferred regional language (Tamil, Kannada, Hindi, English).'
                : `Current language: ${selectedLanguage}. You can switch anytime.`,
            );
            setActiveModal('LANGUAGE');
          },
          {
            rightValue: selectedLanguage,
            rightValueColor: '#202326',
          },
        )}
        {renderRow(
          'Country',
          'globe-outline',
          () => {
            setNotice(
              'Labourly currently serves India. Choose your project city in Workers or when posting a requirement.',
            );
            setActiveModal('COUNTRY');
          },
          {
            rightValue: 'India',
            rightValueColor: '#64748B',
          },
        )}
      </View>

      <Text style={styles.sectionHeader}>Preferences</Text>
      <View style={styles.menuCard}>
        {renderRow('Notifications', 'notifications-outline', () =>
          handleRowClick('notifications', () =>
            setActiveModal('NOTIFICATIONS'),
          ),
        )}
        {showWhatsappOptIn && onToggleWhatsappOptIn && (
          <AnimatedPressable
            accessibilityRole="switch"
            accessibilityLabel={t(
              'whatsappAlertsTitle',
              'WhatsApp Job & Wage Alerts',
            )}
            accessibilityState={{
              checked: whatsappOptIn,
              disabled: whatsappOptInBusy,
            }}
            disabled={whatsappOptInBusy}
            onPress={() => void onToggleWhatsappOptIn(!whatsappOptIn)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              minHeight: 60,
              paddingHorizontal: 16,
              paddingVertical: 12,
              backgroundColor: whatsappOptIn ? '#ECFDF5' : '#FFFFFF',
              borderBottomWidth: 1,
              borderBottomColor: '#E5E7EB',
              opacity: whatsappOptInBusy ? 0.65 : 1,
              gap: 10,
            }}
          >
            <View style={{ flex: 1 }}>
              <Text
                style={{ fontSize: 14.5, fontWeight: '800', color: '#202326' }}
              >
                📱 {t('whatsappAlertsTitle', 'WhatsApp Job & Wage Alerts')}
              </Text>
              <Text
                style={{ fontSize: 12, color: '#475569', fontWeight: '600' }}
              >
                {whatsappOptIn
                  ? t(
                      'whatsappOptInToggle',
                      'Receive booking & wage alerts on WhatsApp',
                    )
                  : t(
                      'whatsappOptInOff',
                      'WhatsApp alerts paused (In-App & Push active)',
                    )}
              </Text>
            </View>
            <View
              style={{
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 999,
                backgroundColor: whatsappOptIn ? '#16A34A' : '#E2E8F0',
              }}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: '800',
                  color: whatsappOptIn ? '#FFFFFF' : '#334155',
                }}
              >
                {whatsappOptIn ? 'ON' : 'OFF'}
              </Text>
            </View>
          </AnimatedPressable>
        )}
      </View>

      <Text style={styles.sectionHeader}>Help & support</Text>
      <View style={styles.menuCard}>
        {renderRow('Help & Support', 'help-circle-outline', () => {
          setNotice(
            'Contact Labourly at labourly.work@gmail.com. No support request has been sent.',
          );
          setActiveModal('SUPPORT');
        })}
        {onRowPress &&
          renderRow('Support requests', 'chatbubble-ellipses-outline', () =>
            onRowPress('support'),
          )}
      </View>

      <Text style={styles.sectionHeader}>Legal & privacy</Text>
      <View style={styles.menuCard}>
        {renderRow('Privacy Policy', 'lock-closed-outline', () => {
          setNotice(
            'Your phone number, job locations, and chat messages are handled privately under our Privacy Policy.',
          );
          setActiveModal('PRIVACY');
        })}
        {renderRow(
          'Terms & Conditions',
          'document-outline',
          () => {
            setNotice(
              'Labourly connects customers and independent workers by quotation. Wages are settled directly.',
            );
            setActiveModal('TERMS');
          },
          { isLast: true },
        )}
      </View>

      <Text style={styles.sectionHeader}>Account management</Text>
      <View style={[styles.menuCard, styles.accountManagementCard]}>
        {onRowPress &&
          renderRow('Delete Account', 'trash-outline', confirmDeletionRequest, {
            subtitle: 'Request removal of your account & personal data',
            tone: 'danger',
          })}
        {onLogout &&
          renderRow(
            busy ? 'Signing out…' : 'Log Out',
            'log-out-outline',
            confirmLogout,
            {
              subtitle: 'Sign out of this device',
              isLast: true,
              tone: 'danger',
            },
          )}
      </View>

      {/* Information Banner (Accessible Alert) */}
      {!!notice && (
        <View style={styles.alertCard}>
          <View style={styles.alertContentRow}>
            <Ionicons name="information-circle" size={22} color="#EAB308" />
            <Text
              accessibilityRole="alert"
              accessibilityLiveRegion="polite"
              style={styles.alertText}
            >
              {notice}
            </Text>
          </View>
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss information"
            onPress={() => {
              setNotice('');
              setActiveModal(null);
            }}
            style={({ pressed }) => [
              styles.dismissButton,
              pressed && styles.dismissButtonPressed,
            ]}
          >
            <Text style={styles.dismissButtonText}>Dismiss information</Text>
          </AnimatedPressable>
        </View>
      )}

      {/* Interactive Modal Dialogs for Every Single Button */}
      <Modal
        visible={activeModal !== null}
        animationType="slide"
        transparent
        onRequestClose={() => setActiveModal(null)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss profile settings"
            onPress={() => setActiveModal(null)}
            style={styles.modalBackdropDismiss}
          />
          <View style={styles.modalContainer} accessibilityViewIsModal>
            <View style={styles.modalHandle} />
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {/* KYC Modal */}
              {activeModal === 'KYC' && (
                <View style={styles.modalBody}>
                  <View style={styles.modalHeader}>
                    <View style={styles.modalIconCircle}>
                      <Ionicons
                        name="shield-checkmark"
                        size={28}
                        color="#202326"
                      />
                    </View>
                    <Text style={styles.modalTitle}>KYC Verification</Text>
                  </View>
                  <View style={styles.modalBox}>
                    <Text style={styles.modalBoxTitle}>
                      Optional contact number
                    </Text>
                    <Text style={styles.modalSubText}>
                      {user?.phone || 'No phone number on profile'}
                    </Text>
                    <Text style={styles.modalDisclaimer}>
                      SMS verification is not enabled in this version. A phone
                      number on the account does not establish identity or KYC.
                    </Text>
                  </View>
                  <View style={styles.modalBox}>
                    <Text style={styles.modalBoxTitle}>
                      Government ID / Aadhaar
                    </Text>
                    <Text style={styles.modalSubText}>
                      Standard government document verification will be enabled
                      in an upcoming release. Please check back later.
                    </Text>
                  </View>
                </View>
              )}

              {/* Language Selector Modal */}
              {activeModal === 'LANGUAGE' && (
                <View style={styles.modalBody}>
                  <View style={styles.modalHeader}>
                    <View style={styles.modalIconCircle}>
                      <Ionicons name="language" size={28} color="#202326" />
                    </View>
                    <Text style={styles.modalTitle}>Select Language</Text>
                  </View>
                  <Text style={styles.modalSubtitle}>
                    Choose your preferred display language for Labourly.
                  </Text>
                  <View style={styles.languageSearch}>
                    <Ionicons name="search-outline" size={18} color="#64748B" />
                    <TextInput
                      accessibilityLabel="Search languages"
                      placeholder="Search languages"
                      value={languageQuery}
                      onChangeText={setLanguageQuery}
                      autoCorrect={false}
                      style={styles.languageSearchInput}
                    />
                  </View>
                  {LANGUAGE_OPTIONS.filter((item) =>
                    `${item.name} ${item.nativeName} ${item.region}`
                      .toLowerCase()
                      .includes(languageQuery.trim().toLowerCase()),
                  ).map((lang) => (
                    <AnimatedPressable
                      key={lang.id}
                      accessibilityRole="radio"
                      accessibilityLabel={`${lang.name}, ${lang.region}`}
                      accessibilityState={{
                        checked:
                          selectedLanguage.toLowerCase() ===
                          lang.name.toLowerCase(),
                      }}
                      onPress={() => {
                        setLanguage(lang.id as SupportedLanguage);
                        setNotice(`Display language set to ${lang.name}.`);
                        setLanguageQuery('');
                        setActiveModal(null);
                      }}
                      style={({ pressed }) => [
                        styles.languageOption,
                        selectedLanguage.toLowerCase() ===
                          lang.name.toLowerCase() &&
                          styles.languageOptionActive,
                        pressed && { opacity: 0.8 },
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.languageOptionTitle}>
                          {lang.nativeName === lang.name
                            ? lang.name
                            : `${lang.nativeName} (${lang.name})`}
                        </Text>
                        <Text style={styles.languageOptionSub}>
                          {lang.region}
                        </Text>
                      </View>
                      {selectedLanguage.toLowerCase() ===
                      lang.name.toLowerCase() ? (
                        <Ionicons
                          name="checkmark-circle"
                          size={22}
                          color="#202326"
                        />
                      ) : (
                        <Ionicons
                          name="ellipse-outline"
                          size={22}
                          color="#CBD5E1"
                        />
                      )}
                    </AnimatedPressable>
                  ))}
                  {LANGUAGE_OPTIONS.every(
                    (item) =>
                      !`${item.name} ${item.nativeName} ${item.region}`
                        .toLowerCase()
                        .includes(languageQuery.trim().toLowerCase()),
                  ) && (
                    <Text style={styles.modalSubText}>
                      No supported language matches that search.
                    </Text>
                  )}
                </View>
              )}

              {/* Country Modal */}
              {activeModal === 'COUNTRY' && (
                <View style={styles.modalBody}>
                  <View style={styles.modalHeader}>
                    <View style={styles.modalIconCircle}>
                      <Ionicons name="globe" size={28} color="#202326" />
                    </View>
                    <Text style={styles.modalTitle}>Country & Coverage</Text>
                  </View>
                  <View style={styles.modalBox}>
                    <Text style={styles.modalBoxTitle}>
                      Country: India (🇮🇳 +91)
                    </Text>
                    <Text style={styles.modalSubText}>
                      Currency: Indian Rupee (INR ₹)
                    </Text>
                  </View>
                  <View style={styles.modalBox}>
                    <Text style={styles.modalBoxTitle}>
                      Active Regional Hubs
                    </Text>
                    <Text style={styles.modalSubText}>
                      • Bengaluru, Karnataka (LGD:29){'\n'}• Coimbatore, Tamil
                      Nadu (LGD:33){'\n'}• Chennai, Tamil Nadu (LGD:33){'\n'}•
                      Krishnagiri & Hosur (LGD:33)
                    </Text>
                  </View>
                </View>
              )}

              {/* Notification settings are not persisted until push is configured. */}
              {activeModal === 'NOTIFICATIONS' && (
                <View style={styles.modalBody}>
                  <Text style={styles.modalTitle}>Notifications</Text>
                  <Text style={styles.modalSubText}>
                    In-app alerts are available in your notification inbox.
                    Background notification preferences are not available yet.
                  </Text>
                  {onRowPress && (
                    <AnimatedPressable
                      accessibilityRole="button"
                      accessibilityLabel="Open notification inbox"
                      onPress={() => {
                        setActiveModal(null);
                        onRowPress('notifications');
                      }}
                      style={styles.modalChatButton}
                    >
                      <Text style={styles.modalChatButtonText}>
                        Open notification inbox
                      </Text>
                    </AnimatedPressable>
                  )}
                </View>
              )}
              {/* Help & Support Modal */}
              {activeModal === 'SUPPORT' && (
                <View style={styles.modalBody}>
                  <View style={styles.modalHeader}>
                    <View style={styles.modalIconCircle}>
                      <Ionicons name="help-circle" size={28} color="#202326" />
                    </View>
                    <Text style={styles.modalTitle}>Help & Support</Text>
                  </View>
                  <View style={styles.modalBox}>
                    <Text style={styles.modalBoxTitle}>Email Labourly</Text>
                    <Text selectable style={styles.modalSubText}>
                      labourly.work@gmail.com
                    </Text>
                    <AnimatedPressable
                      accessibilityRole="button"
                      accessibilityLabel="Email Labourly support"
                      onPress={async () => {
                        try {
                          await Linking.openURL(
                            'mailto:labourly.work@gmail.com?subject=Labourly%20support',
                          );
                          setSupportStatus(
                            'Your email app was opened. Review and send your message there. No support request has been sent by Labourly.',
                          );
                        } catch {
                          setSupportStatus(
                            'Could not open an email app. Write to labourly.work@gmail.com using your preferred email service.',
                          );
                        }
                      }}
                      style={styles.modalChatButton}
                    >
                      <Text style={styles.modalChatButtonText}>
                        Compose support email
                      </Text>
                    </AnimatedPressable>
                  </View>
                  {!!supportStatus && (
                    <Text accessibilityRole="alert" style={styles.modalSubText}>
                      {supportStatus}
                    </Text>
                  )}
                  <Text style={styles.modalDisclaimer}>
                    Describe the problem and include a booking reference if
                    relevant. Never send passwords, sign-in codes or payment
                    credentials. Response hours are not yet published; this is
                    not an emergency service.
                  </Text>
                </View>
              )}

              {/* Privacy Policy Modal */}
              {activeModal === 'PRIVACY' && (
                <View style={styles.modalBody}>
                  <View style={styles.modalHeader}>
                    <View style={styles.modalIconCircle}>
                      <Ionicons name="lock-closed" size={28} color="#202326" />
                    </View>
                    <Text style={styles.modalTitle}>Privacy Policy</Text>
                  </View>
                  <View style={styles.modalBox}>
                    <Text style={styles.modalBoxTitle}>
                      1. Location Privacy
                    </Text>
                    <Text style={styles.modalSubText}>
                      Your location is only used to query service hubs (e.g.
                      Bengaluru, Coimbatore). Exact residential GPS coordinates
                      are never shared publicly.
                    </Text>
                  </View>
                  <View style={styles.modalBox}>
                    <Text style={styles.modalBoxTitle}>
                      2. Private Booking Messages
                    </Text>
                    <Text style={styles.modalSubText}>
                      Worker-customer chat logs are restricted to authorized
                      booking participants and support safety reviews.
                    </Text>
                  </View>
                  <View style={styles.modalBox}>
                    <Text style={styles.modalBoxTitle}>
                      3. Account &amp; Data Deletion
                    </Text>
                    <Text style={styles.modalSubText}>
                      You can request full account deletion anytime via Profile
                      → Delete Account, on our web page, or by emailing
                      labourly.work@gmail.com.
                    </Text>
                  </View>
                  <AnimatedPressable
                    accessibilityRole="button"
                    accessibilityLabel="Open full Privacy Policy online"
                    onPress={() => {
                      void openLegalDocument('privacy');
                    }}
                    style={{
                      backgroundColor: '#FFFBEB',
                      borderColor: '#FDE68A',
                      borderWidth: 1,
                      borderRadius: 10,
                      paddingVertical: 10,
                      paddingHorizontal: 14,
                      alignItems: 'center',
                    }}
                  >
                    <Text
                      style={{
                        color: '#92400E',
                        fontWeight: '700',
                        fontSize: 13.5,
                      }}
                    >
                      Open full Privacy Policy ↗
                    </Text>
                  </AnimatedPressable>
                  <AnimatedPressable
                    accessibilityRole="button"
                    accessibilityLabel="Open account deletion page online"
                    onPress={() => {
                      void openLegalDocument('delete-account');
                    }}
                    style={{
                      backgroundColor: '#FEF2F2',
                      borderColor: '#FECACA',
                      borderWidth: 1,
                      borderRadius: 10,
                      paddingVertical: 10,
                      paddingHorizontal: 14,
                      alignItems: 'center',
                    }}
                  >
                    <Text
                      style={{
                        color: '#991B1B',
                        fontWeight: '700',
                        fontSize: 13.5,
                      }}
                    >
                      Open Account Deletion Page ↗
                    </Text>
                  </AnimatedPressable>
                </View>
              )}

              {/* Terms & Conditions Modal */}
              {activeModal === 'TERMS' && (
                <View style={styles.modalBody}>
                  <View style={styles.modalHeader}>
                    <View style={styles.modalIconCircle}>
                      <Ionicons
                        name="document-text"
                        size={28}
                        color="#202326"
                      />
                    </View>
                    <Text style={styles.modalTitle}>Terms & Conditions</Text>
                  </View>
                  <View style={styles.modalBox}>
                    <Text style={styles.modalBoxTitle}>
                      1. Fair Marketplace Rates
                    </Text>
                    <Text style={styles.modalSubText}>
                      Workers quote independently based on trade skill,
                      materials, and project duration.
                    </Text>
                  </View>
                  <View style={styles.modalBox}>
                    <Text style={styles.modalBoxTitle}>
                      2. Payments & support
                    </Text>
                    <Text style={styles.modalSubText}>
                      Labourly does not currently provide wallet payments or
                      escrow. Confirm the quotation and work scope before
                      accepting a booking. Contact support if a problem occurs;
                      outcomes are not guaranteed.
                    </Text>
                  </View>
                  <AnimatedPressable
                    accessibilityRole="button"
                    accessibilityLabel="Open full Terms and Conditions online"
                    onPress={() => {
                      void openLegalDocument('terms');
                    }}
                    style={{
                      backgroundColor: '#FFFBEB',
                      borderColor: '#FDE68A',
                      borderWidth: 1,
                      borderRadius: 10,
                      paddingVertical: 10,
                      paddingHorizontal: 14,
                      alignItems: 'center',
                    }}
                  >
                    <Text
                      style={{
                        color: '#92400E',
                        fontWeight: '700',
                        fontSize: 13.5,
                      }}
                    >
                      Open full Terms &amp; Conditions ↗
                    </Text>
                  </AnimatedPressable>
                </View>
              )}

              <AnimatedPressable
                onPress={() => setActiveModal(null)}
                style={styles.modalCloseButton}
              >
                <Text style={styles.modalCloseButtonText}>Close</Text>
              </AnimatedPressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingHorizontal: 2,
  },
  headerTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: '#202326',
    letterSpacing: -0.5,
  },
  editHeaderButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#FFCC25',
    borderWidth: 1.5,
    borderColor: '#FDE047',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#FFCC25',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 2,
  },
  editHeaderButtonPressed: {
    backgroundColor: '#EAB308',
  },
  profileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#202326',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
    gap: 14,
    marginBottom: 8,
  },
  profileHeroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  avatarCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#FFCC25',
    borderWidth: 3,
    borderColor: '#FDE047',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#FFCC25',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 2,
  },
  avatarImage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
    borderRadius: 36,
  },
  avatarInitialText: {
    color: '#202326',
    fontSize: 30,
    fontWeight: '800',
  },
  profileMetaColumn: {
    flex: 1,
    gap: 4,
  },
  profileName: {
    fontSize: 20,
    fontWeight: '800',
    color: '#202326',
  },
  profileRole: {
    fontSize: 14,
    color: '#64748B',
    fontWeight: '500',
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 14,
    alignSelf: 'flex-start',
    gap: 5,
    marginTop: 2,
  },
  verifiedBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#16A34A',
  },
  unverifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 14,
    alignSelf: 'flex-start',
    gap: 5,
    marginTop: 2,
  },
  unverifiedBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  companyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFDF5',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FEF08A',
  },
  companyBannerText: {
    color: '#202326',
    fontWeight: '700',
    fontSize: 14,
  },
  locationBanner: {
    borderRadius: 14,
    padding: 14,
    backgroundColor: '#FFFDF5',
    borderWidth: 1,
    borderColor: '#FEF08A',
    gap: 6,
  },
  locationHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  locationEditText: {
    color: '#92400E',
    fontSize: 13,
    fontWeight: '800',
  },
  locationEditHint: {
    color: '#92400E',
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 24,
  },
  locationHeaderLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#B45309',
    letterSpacing: 0.5,
  },
  locationTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#202326',
    marginLeft: 22,
  },
  locationPin: {
    fontSize: 12,
    color: '#64748B',
    marginLeft: 22,
  },
  findWorkersButton: {
    marginTop: 8,
    backgroundColor: '#FFCC25',
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: '#FDE047',
  },
  findWorkersButtonText: {
    color: '#202326',
    fontWeight: '800',
    fontSize: 13,
  },
  phoneVerifiedNote: {
    color: '#64748B',
    fontSize: 13,
  },
  sectionHeader: {
    fontSize: 18,
    fontWeight: '800',
    color: '#202326',
    marginTop: 12,
    marginBottom: 4,
    paddingHorizontal: 2,
  },
  menuCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#202326',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
    overflow: 'hidden',
  },
  rowPressable: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#F1F5F9',
  },
  rowPressableLast: {
    borderBottomWidth: 0,
  },
  rowPressablePressed: {
    backgroundColor: '#FFFBEB',
  },
  rowInnerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    width: '100%',
    minHeight: 56,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FEF08A',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  dangerIconCircle: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  dangerRowLabel: {
    color: '#B42318',
  },
  accountManagementCard: {
    borderColor: '#FECACA',
  },
  rowTextContainer: {
    flex: 1,
    justifyContent: 'center',
    paddingRight: 8,
  },
  rowLabel: {
    color: '#202326',
    fontSize: 15,
    fontWeight: '600',
  },
  rowSubtitle: {
    color: '#64748B',
    fontSize: 12,
    marginTop: 2,
  },
  rowRightValue: {
    color: '#64748B',
    fontSize: 14,
    marginRight: 8,
  },
  alertCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#FEF08A',
    shadowColor: '#202326',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
    gap: 12,
  },
  alertContentRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  alertText: {
    color: '#202326',
    fontSize: 14,
    flex: 1,
    lineHeight: 20,
  },
  dismissButton: {
    backgroundColor: '#FFFDF5',
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#FEF08A',
  },
  dismissButtonPressed: {
    backgroundColor: '#FEF9C3',
  },
  dismissButtonText: {
    color: '#202326',
    fontWeight: '700',
    fontSize: 13,
  },
  logoutButton: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    height: 56,
    borderWidth: 1.5,
    borderColor: '#FEE2E2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: 8,
    marginBottom: 28,
    shadowColor: '#EF4444',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  logoutButtonPressed: {
    backgroundColor: '#FEF2F2',
  },
  logoutButtonText: {
    color: '#EF4444',
    fontSize: 16,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(32, 35, 38, 0.65)',
    justifyContent: 'flex-end',
  },
  modalBackdropDismiss: {
    ...StyleSheet.absoluteFill,
  },
  modalContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 24,
    maxHeight: '88%',
    width: '100%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 10,
  },
  modalHandle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 4,
    backgroundColor: '#D1D5DB',
    marginBottom: 14,
  },
  modalBody: {
    gap: 14,
  },
  modalHeader: {
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  modalIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFCC25',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#202326',
  },
  modalSubtitle: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
  },
  modalBox: {
    backgroundColor: '#FFFDF5',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#FEF08A',
    gap: 6,
  },
  modalBoxTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#202326',
  },
  modalStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  modalStatusTextGreen: {
    fontSize: 14,
    fontWeight: '700',
    color: '#16A34A',
  },
  modalSubText: {
    fontSize: 13,
    color: '#475569',
    lineHeight: 18,
  },
  modalDisclaimer: {
    fontSize: 12,
    color: '#94A3B8',
    fontStyle: 'italic',
    lineHeight: 16,
    marginTop: 4,
  },
  modalChatButton: {
    marginTop: 6,
    backgroundColor: '#FFCC25',
    paddingVertical: 10,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  modalChatButtonText: {
    color: '#202326',
    fontWeight: '800',
    fontSize: 13,
  },
  languageOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  languageOptionActive: {
    borderColor: '#FFCC25',
    backgroundColor: '#FFFDF5',
  },
  languageSearch: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  languageSearchInput: {
    flex: 1,
    minHeight: 44,
    color: '#202326',
    fontSize: 15,
  },
  languageOptionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#202326',
  },
  languageOptionSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  notificationToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderColor: '#F1F5F9',
  },
  notificationToggleTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#202326',
  },
  notificationToggleSub: {
    fontSize: 12,
    color: '#64748B',
  },
  modalCloseButton: {
    marginTop: 18,
    backgroundColor: '#202326',
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCloseButtonText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 15,
  },
});
