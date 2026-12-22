import { useEffect } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type AlertButton,
  type AlertOptions,
} from 'react-native';
import { create } from 'zustand';
import { palette } from './theme';

export interface WebAlertEntry {
  id: number;
  title: string;
  message?: string;
  buttons: AlertButton[];
  options?: AlertOptions;
}

interface WebAlertState {
  queue: WebAlertEntry[];
  enqueue: (entry: Omit<WebAlertEntry, 'id'>) => void;
  dismissTop: () => WebAlertEntry | undefined;
  clear: () => void;
}

let nextAlertId = 1;
let installed = false;

export const useWebAlertStore = create<WebAlertState>((set, get) => ({
  queue: [],
  enqueue: (entry) =>
    set((state) => ({
      queue: [...state.queue, { ...entry, id: nextAlertId++ }],
    })),
  dismissTop: () => {
    const top = get().queue[0];
    if (!top) return undefined;
    set((state) => ({ queue: state.queue.slice(1) }));
    return top;
  },
  clear: () => set({ queue: [] }),
}));

export function showWebAlert(
  title: string,
  message?: string,
  buttons?: AlertButton[],
  options?: AlertOptions,
): void {
  const normalizedButtons: AlertButton[] =
    buttons && buttons.length > 0 ? buttons : [{ text: 'OK' }];
  useWebAlertStore.getState().enqueue({
    title,
    message,
    buttons: normalizedButtons,
    options,
  });
}

/**
 * Replaces react-native-web's no-op Alert.alert with our in-app modal queue.
 * Native iOS/Android keep their system Alert implementation untouched.
 */
export function installWebAlertBridge(): void {
  if (Platform.OS !== 'web' || installed) return;
  installed = true;
  Alert.alert = ((
    title: string,
    message?: string,
    buttons?: AlertButton[],
    options?: AlertOptions,
  ) => {
    showWebAlert(title, message, buttons, options);
  }) as typeof Alert.alert;
}

function dismissWithCancel(entry: WebAlertEntry) {
  const cancelBtn = entry.buttons.find((b) => b.style === 'cancel');
  if (entry.options?.cancelable === false) return;
  if (!cancelBtn && entry.buttons.length > 1) return;
  if (entry.buttons.length === 1 && entry.buttons[0]?.onPress && !cancelBtn) {
    return;
  }
  useWebAlertStore.getState().dismissTop();
  cancelBtn?.onPress?.();
  entry.options?.onDismiss?.();
}

export function WebAlertHost() {
  const current = useWebAlertStore((s) => s.queue[0] ?? null);

  useEffect(() => {
    if (Platform.OS !== 'web' || !current) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        dismissWithCancel(current);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [current]);

  if (!current) return null;

  const stackButtons = current.buttons.length >= 3;
  const pressButton = (button: AlertButton) => {
    useWebAlertStore.getState().dismissTop();
    button.onPress?.();
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => dismissWithCancel(current)}
    >
      <View style={styles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close dialog backdrop"
          onPress={() => dismissWithCancel(current)}
          style={StyleSheet.absoluteFill}
        />
        <View
          accessibilityRole="alert"
          accessibilityViewIsModal
          style={styles.card}
        >
          <Text accessibilityRole="header" style={styles.title}>
            {current.title}
          </Text>

          {!!current.message && (
            <ScrollView style={styles.messageScroll}>
              <Text style={styles.message}>{current.message}</Text>
            </ScrollView>
          )}

          <View style={[styles.actions, stackButtons && styles.actionsStacked]}>
            {current.buttons.map((button, index) => {
              const label = button.text?.trim() || 'OK';
              const isCancel = button.style === 'cancel';
              const isDestructive = button.style === 'destructive';
              return (
                <Pressable
                  key={`${current.id}-${index}-${label}`}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  onPress={() => pressButton(button)}
                  style={({ pressed }) => [
                    styles.button,
                    stackButtons && styles.buttonFullWidth,
                    isCancel
                      ? styles.buttonCancel
                      : isDestructive
                        ? styles.buttonDestructive
                        : styles.buttonPrimary,
                    pressed && styles.buttonPressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.buttonText,
                      isCancel
                        ? styles.buttonCancelText
                        : isDestructive
                          ? styles.buttonDestructiveText
                          : styles.buttonPrimaryText,
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(24, 26, 29, 0.52)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 22,
    gap: 14,
  },
  title: {
    color: palette.ink,
    fontSize: 19,
    fontWeight: '800',
    lineHeight: 25,
  },
  messageScroll: {
    maxHeight: 320,
  },
  message: {
    color: '#374151',
    fontSize: 14.5,
    lineHeight: 22,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  actionsStacked: {
    flexDirection: 'column',
  },
  button: {
    minHeight: 46,
    minWidth: 110,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonFullWidth: {
    width: '100%',
  },
  buttonPrimary: {
    backgroundColor: palette.yellow,
  },
  buttonCancel: {
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  buttonDestructive: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
  },
  buttonPressed: {
    opacity: 0.85,
  },
  buttonText: {
    fontSize: 14.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  buttonPrimaryText: {
    color: palette.ink,
  },
  buttonCancelText: {
    color: '#374151',
  },
  buttonDestructiveText: {
    color: '#B91C1C',
  },
});
