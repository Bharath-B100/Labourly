import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AnimatedPressable } from '../components/ui';

export const ONBOARDING_COLORS = {
  yellow: '#FFC928',
  yellowDark: '#EAB51D',
  yellowSoft: '#FFF8DC',
  yellowTint: '#FFFBEB',
  ink: '#202124',
  secondary: '#737373',
  background: '#FFFFFF',
  surfaceMuted: '#F7F7F7',
  border: '#E8E8E8',
  success: '#168A55',
  successSoft: '#ECFDF5',
  successBorder: '#A7F3D0',
  error: '#D64545',
  errorSoft: '#FEF2F2',
  errorBorder: '#FECACA',
} as const;

export function tradeIconName(
  code?: string,
  name?: string,
): ComponentProps<typeof Ionicons>['name'] {
  const key = `${code ?? ''} ${name ?? ''}`.toUpperCase();
  if (key.includes('CARPENTER') || key.includes('WOOD'))
    return 'hammer-outline';
  if (key.includes('ELECTRIC')) return 'flash-outline';
  if (key.includes('PLUMB')) return 'water-outline';
  if (key.includes('PAINT')) return 'color-palette-outline';
  if (key.includes('WELD') || key.includes('FABRICAT')) return 'flame-outline';
  if (key.includes('MASON') || key.includes('CIVIL') || key.includes('TILE')) {
    return 'construct-outline';
  }
  if (key.includes('CLEAN') || key.includes('HOUSEKEEP')) {
    return 'sparkles-outline';
  }
  if (key.includes('AC') || key.includes('HVAC') || key.includes('APPLIANCE')) {
    return 'snow-outline';
  }
  return 'briefcase-outline';
}

export function OnboardingBottomSheet({
  visible,
  onClose,
  title,
  subtitle,
  closeLabel,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  closeLabel: string;
  children: React.ReactNode;
}) {
  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={sheetStyles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Dismiss ${title.toLowerCase()}`}
          onPress={onClose}
          style={sheetStyles.scrim}
        />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={sheetStyles.keyboardWrapper}
        >
          <SafeAreaView edges={['bottom']} style={sheetStyles.surface}>
            <View style={sheetStyles.handleRow}>
              <View style={sheetStyles.handle} />
            </View>
            <View style={sheetStyles.header}>
              <View style={sheetStyles.headerCopy}>
                <Text accessibilityRole="header" style={sheetStyles.title}>
                  {title}
                </Text>
                {!!subtitle && (
                  <Text style={sheetStyles.subtitle}>{subtitle}</Text>
                )}
              </View>
              <AnimatedPressable
                accessibilityRole="button"
                accessibilityLabel={closeLabel}
                onPress={onClose}
                style={sheetStyles.closeButton}
              >
                <Ionicons
                  name="close"
                  size={20}
                  color={ONBOARDING_COLORS.ink}
                />
              </AnimatedPressable>
            </View>
            <ScrollView
              style={sheetStyles.scroll}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={Platform.OS === 'web'}
              contentContainerStyle={sheetStyles.body}
            >
              {children}
            </ScrollView>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

export function OnboardingConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (!busy) onCancel();
      }}
    >
      <View style={dialogStyles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Close ${title.toLowerCase()}`}
          onPress={() => {
            if (!busy) onCancel();
          }}
          style={StyleSheet.absoluteFill}
        />
        <View style={dialogStyles.card}>
          <Text accessibilityRole="header" style={dialogStyles.title}>
            {title}
          </Text>
          <Text style={dialogStyles.message}>{message}</Text>
          <View style={dialogStyles.actions}>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel={cancelLabel}
              disabled={busy}
              onPress={onCancel}
              style={dialogStyles.cancelBtn}
            >
              <Text style={dialogStyles.cancelText}>{cancelLabel}</Text>
            </AnimatedPressable>
            <AnimatedPressable
              accessibilityRole="button"
              accessibilityLabel={confirmLabel}
              disabled={busy}
              onPress={onConfirm}
              style={[
                dialogStyles.confirmBtn,
                destructive
                  ? dialogStyles.confirmDestructive
                  : dialogStyles.confirmPrimary,
                busy && { opacity: 0.6 },
              ]}
            >
              <Text
                style={[
                  dialogStyles.confirmText,
                  destructive && dialogStyles.confirmDestructiveText,
                ]}
              >
                {busy ? 'Please wait…' : confirmLabel}
              </Text>
            </AnimatedPressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const sheetStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(32, 33, 36, 0.45)',
  },
  scrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  keyboardWrapper: {
    maxHeight: '88%',
  },
  surface: {
    maxHeight: '100%',
    overflow: 'hidden',
    backgroundColor: ONBOARDING_COLORS.background,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: 16,
    borderTopWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
  },
  scroll: {
    flexShrink: 1,
  },
  handleRow: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 6,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D4D4D8',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: ONBOARDING_COLORS.border,
    gap: 12,
  },
  headerCopy: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: ONBOARDING_COLORS.ink,
  },
  subtitle: {
    fontSize: 13,
    color: ONBOARDING_COLORS.secondary,
  },
  closeButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: ONBOARDING_COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    padding: 20,
    gap: 12,
  },
});

const dialogStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(32, 33, 36, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: ONBOARDING_COLORS.background,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
    padding: 20,
    gap: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: ONBOARDING_COLORS.ink,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    color: ONBOARDING_COLORS.secondary,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  cancelBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.border,
    backgroundColor: ONBOARDING_COLORS.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: ONBOARDING_COLORS.ink,
  },
  confirmBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  confirmPrimary: {
    backgroundColor: ONBOARDING_COLORS.yellow,
  },
  confirmDestructive: {
    backgroundColor: ONBOARDING_COLORS.errorSoft,
    borderWidth: 1,
    borderColor: ONBOARDING_COLORS.errorBorder,
  },
  confirmText: {
    fontSize: 14,
    fontWeight: '800',
    color: ONBOARDING_COLORS.ink,
  },
  confirmDestructiveText: {
    color: ONBOARDING_COLORS.error,
  },
});
