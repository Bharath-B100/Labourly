import { useRef, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { resolveMediaUrl } from '../api/media';
import { pickAndUploadPhoto } from '../utils/imagePicker';
import { formatNetworkError } from '../utils/networkError';
import { AnimatedPressable } from '../components/ui';
import { ONBOARDING_COLORS, OnboardingConfirmDialog } from './onboardingTheme';

export function ProfilePhotoUploader({
  value,
  disabled = false,
  error,
  onChange,
}: {
  value: string;
  disabled?: boolean;
  error?: string;
  onChange: (nextUrl: string) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const uploadLock = useRef(false);

  const previewUri = resolveMediaUrl(value);
  const hasPhoto = Boolean(previewUri);

  const startUpload = async () => {
    if (uploadLock.current || disabled) return;
    uploadLock.current = true;
    setUploading(true);
    setProgress(5);
    setUploadError('');
    setUploadSuccess(false);
    try {
      const asset = await pickAndUploadPhoto({
        entityType: 'PROFILE_AVATAR',
        onProgress: (pct) => setProgress(pct),
      });
      if (asset) {
        if (!asset.url) {
          throw new Error(
            'Upload finished without a valid photo URL. Please try again.',
          );
        }
        setPreviewFailed(false);
        onChange(asset.url);
        setUploadSuccess(true);
      }
    } catch (err) {
      setUploadError(
        formatNetworkError(
          err,
          'Could not upload your profile photo. Please try again.',
        ),
      );
    } finally {
      uploadLock.current = false;
      setUploading(false);
      setProgress(0);
    }
  };

  return (
    <View style={[styles.card, !!error && styles.cardError]}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Profile photo</Text>
        <View style={styles.optionalBadge}>
          <Text style={styles.optionalBadgeText}>Optional</Text>
        </View>
      </View>

      <View style={styles.mainRow}>
        <View style={styles.avatarFrame}>
          {previewUri && !previewFailed ? (
            <Image
              accessibilityLabel="Profile photo preview"
              source={{ uri: previewUri }}
              onError={() => setPreviewFailed(true)}
              style={styles.avatarImage}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.avatarPlaceholder}>
              <Ionicons
                name="person-outline"
                size={28}
                color={ONBOARDING_COLORS.secondary}
              />
            </View>
          )}
        </View>

        <View style={styles.metaCol}>
          <Text style={styles.metaPrimary}>
            {hasPhoto
              ? previewFailed
                ? 'Photo uploaded (preview unavailable offline)'
                : 'Profile photo ready'
              : 'Add a clear face or work photo'}
          </Text>
          <Text style={styles.metaSecondary}>
            JPEG, PNG or WebP · Compressed up to 5 MB
          </Text>

          <View style={styles.buttonRow}>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel={
                hasPhoto ? 'Replace profile photo' : 'Upload profile photo'
              }
              disabled={disabled || uploading}
              onPress={() => {
                void startUpload();
              }}
              style={[
                styles.primaryActionBtn,
                (disabled || uploading) && { opacity: 0.6 },
              ]}
            >
              <Ionicons
                name={hasPhoto ? 'images-outline' : 'camera-outline'}
                size={16}
                color={ONBOARDING_COLORS.ink}
              />
              <Text style={styles.primaryActionText}>
                {uploading
                  ? 'Uploading…'
                  : hasPhoto
                    ? 'Replace photo'
                    : 'Upload photo'}
              </Text>
            </AnimatedPressable>

            {hasPhoto && (
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel="Remove profile photo"
                disabled={disabled || uploading}
                onPress={() => setConfirmRemoveOpen(true)}
                style={[
                  styles.removeActionBtn,
                  (disabled || uploading) && { opacity: 0.5 },
                ]}
              >
                <Ionicons
                  name="trash-outline"
                  size={16}
                  color={ONBOARDING_COLORS.error}
                />
                <Text style={styles.removeActionText}>Remove</Text>
              </AnimatedPressable>
            )}
          </View>
        </View>
      </View>

      {uploading && (
        <View style={styles.progressSection}>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${Math.min(100, Math.max(8, progress))}%` },
              ]}
            />
          </View>
          <Text style={styles.progressLabel}>
            {progress >= 95
              ? 'Saving photo on server…'
              : `Uploading photo… ${progress}%`}
          </Text>
        </View>
      )}

      {uploadSuccess && !uploading && (
        <View style={styles.successBanner}>
          <Ionicons
            name="checkmark-circle-outline"
            size={16}
            color={ONBOARDING_COLORS.success}
          />
          <Text style={styles.successText}>
            Photo uploaded to your worker profile.
          </Text>
        </View>
      )}

      {!!(uploadError || error) && (
        <View accessibilityRole="alert" style={styles.errorBanner}>
          <Ionicons
            name="alert-circle-outline"
            size={16}
            color={ONBOARDING_COLORS.error}
          />
          <Text style={styles.errorText}>{uploadError || error}</Text>
          {!!uploadError && (
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel="Retry photo upload"
              onPress={() => {
                void startUpload();
              }}
              style={styles.retryLink}
            >
              <Text style={styles.retryText}>Retry</Text>
            </AnimatedPressable>
          )}
        </View>
      )}

      <OnboardingConfirmDialog
        visible={confirmRemoveOpen}
        title="Remove profile photo?"
        message="Your worker profile will show your trade icon instead of a photo. You can upload a photo again anytime."
        confirmLabel="Remove photo"
        destructive
        onCancel={() => setConfirmRemoveOpen(false)}
        onConfirm={() => {
          setConfirmRemoveOpen(false);
          setUploadError('');
          setUploadSuccess(false);
          setPreviewFailed(false);
          onChange('');
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: ONBOARDING_COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
    borderRadius: 16,
    padding: 14,
    gap: 12,
  },
  cardError: {
    borderColor: ONBOARDING_COLORS.error,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    color: ONBOARDING_COLORS.ink,
  },
  optionalBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: ONBOARDING_COLORS.background,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
  },
  optionalBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: ONBOARDING_COLORS.secondary,
  },
  mainRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  avatarFrame: {
    width: 72,
    height: 72,
    borderRadius: 36,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: ONBOARDING_COLORS.yellow,
    backgroundColor: ONBOARDING_COLORS.background,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ONBOARDING_COLORS.background,
  },
  metaCol: {
    flex: 1,
    gap: 4,
  },
  metaPrimary: {
    fontSize: 14,
    fontWeight: '700',
    color: ONBOARDING_COLORS.ink,
  },
  metaSecondary: {
    fontSize: 12,
    color: ONBOARDING_COLORS.secondary,
  },
  buttonRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: ONBOARDING_COLORS.yellow,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    minHeight: 38,
  },
  primaryActionText: {
    fontSize: 13,
    fontWeight: '800',
    color: ONBOARDING_COLORS.ink,
  },
  removeActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: ONBOARDING_COLORS.background,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.errorBorder,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 10,
    minHeight: 38,
  },
  removeActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: ONBOARDING_COLORS.error,
  },
  progressSection: {
    gap: 6,
  },
  progressTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: ONBOARDING_COLORS.border,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: ONBOARDING_COLORS.yellow,
  },
  progressLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: ONBOARDING_COLORS.ink,
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 10,
    borderRadius: 10,
    backgroundColor: ONBOARDING_COLORS.successSoft,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.successBorder,
  },
  successText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: ONBOARDING_COLORS.success,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: ONBOARDING_COLORS.errorSoft,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.errorBorder,
  },
  errorText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: ONBOARDING_COLORS.error,
  },
  retryLink: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: ONBOARDING_COLORS.background,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.errorBorder,
  },
  retryText: {
    fontSize: 12,
    fontWeight: '800',
    color: ONBOARDING_COLORS.error,
  },
});
