import { Ionicons } from '@expo/vector-icons';
import { GlassBackdrop, Brand, glassSurface, GlassRim } from './theme';
import { GlassReveal, useGlassMotion } from './glass';
import { useWebShellActive } from '../web/WebShellContext';
import {
  ActivityIndicator,
  Animated,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  type RefreshControlProps,
  type PressableProps,
  type StyleProp,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewProps,
  type ViewStyle,
  TextInput,
  type TextInputProps,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Children,
  useCallback,
  useEffect,
  useRef,
  useState,
  isValidElement,
  type ComponentProps,
  type PropsWithChildren,
  type ReactElement,
  type ReactNode,
} from 'react';

const MotionNativePressable = Animated.createAnimatedComponent(Pressable);

/** A lightweight press animation for screen controls that are not full Action buttons. */
export function AnimatedPressable({
  children,
  disabled,
  onPressIn,
  onPressOut,
  style,
  ...props
}: PressableProps) {
  const reduced = useGlassMotion();
  const [pressed, setPressed] = useState(false);
  const [scale] = useState(() => new Animated.Value(1));
  useEffect(() => () => scale.stopAnimation(), [scale]);

  const animate = (toValue: number) => {
    scale.stopAnimation();
    if (reduced || disabled) {
      scale.setValue(1);
      return;
    }
    Animated.spring(scale, {
      toValue,
      speed: 32,
      bounciness: 2,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  };
  const withScale = (value: StyleProp<ViewStyle>) => {
    const flattened = StyleSheet.flatten(value);
    return [
      {
        ...flattened,
        transform: [...(flattened?.transform ?? []), { scale }],
      },
    ];
  };
  // Evaluate pressed callbacks in React state so MotionNativePressable always
  // receives a static style array (NativeWind drops function style callbacks).
  const resolvedStyle =
    typeof style === 'function'
      ? style({ pressed: !disabled && pressed })
      : style;
  const combinedStyle = withScale(resolvedStyle);
  const childItems =
    typeof children === 'function' ? [] : Children.toArray(children);
  const plainTextButton =
    props.accessibilityRole === 'button' &&
    childItems.length === 1 &&
    isValidElement(childItems[0]) &&
    childItems[0].type === Text;
  const autoIcon = plainTextButton
    ? actionIcon(
        typeof props.accessibilityLabel === 'string'
          ? props.accessibilityLabel
          : String(
              (childItems[0] as ReactElement<{ children?: ReactNode }>).props
                .children ?? '',
            ),
      )
    : null;

  return (
    <MotionNativePressable
      {...props}
      disabled={disabled}
      onPressIn={(event) => {
        if (!disabled) setPressed(true);
        animate(0.975);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setPressed(false);
        animate(1);
        onPressOut?.(event);
      }}
      style={
        combinedStyle as unknown as ComponentProps<
          typeof MotionNativePressable
        >['style']
      }
    >
      {autoIcon ? (
        <View
          pointerEvents="none"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          }}
        >
          <Ionicons
            accessible={false}
            testID="pressable-action-icon"
            name={autoIcon}
            size={18}
            color="#202326"
          />
          {childItems[0]}
        </View>
      ) : (
        children
      )}
    </MotionNativePressable>
  );
}

function actionIcon(
  label: string,
): ComponentProps<typeof Ionicons>['name'] | null {
  const value = label.toLocaleLowerCase();
  if (/retry|try again|reload/.test(value)) return 'refresh-circle-outline';
  if (/cancel|delete|remove|discard|logout/.test(value))
    return 'close-circle-outline';
  if (/close|hide|dismiss/.test(value)) return 'close-outline';
  if (/save worker|saved worker/.test(value)) return 'heart-outline';
  if (/save|draft/.test(value)) return 'save-outline';
  if (/post|publish|create|add/.test(value)) return 'add-circle-outline';
  if (/send|quote|message/.test(value)) return 'send-outline';
  if (/location|city|address/.test(value)) return 'location-outline';
  if (/filter/.test(value)) return 'options-outline';
  if (/search|find/.test(value)) return 'search-outline';
  if (/edit|change|update/.test(value)) return 'create-outline';
  if (/accept|approve|confirm|complete|verify|continue|done/.test(value))
    return 'checkmark-circle-outline';
  if (/report|flag/.test(value)) return 'flag-outline';
  if (/block/.test(value)) return 'ban-outline';
  if (/call|phone/.test(value)) return 'call-outline';
  if (/share/.test(value)) return 'share-social-outline';
  if (/help|support/.test(value)) return 'help-circle-outline';
  if (/view|open|review|details/.test(value)) return 'eye-outline';
  return null;
}

export function KeyboardAvoidView({
  children,
  style,
}: PropsWithChildren<{ style?: ViewProps['style'] }>) {
  const rootRef = useRef<View>(null);
  const keyboardTopRef = useRef<number | null>(null);
  const [androidKeyboardOverlap, setAndroidKeyboardOverlap] = useState(0);

  const updateOverlap = useCallback(() => {
    const keyboardTop = keyboardTopRef.current;
    if (
      Platform.OS !== 'android' ||
      keyboardTop === null ||
      !rootRef.current?.measureInWindow
    ) {
      return;
    }
    rootRef.current.measureInWindow((_x, y, _width, height) => {
      const overlap = Math.max(0, Math.ceil(y + height - keyboardTop));
      setAndroidKeyboardOverlap((prev) => (prev === overlap ? prev : overlap));
    });
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'android') {
      return;
    }
    const showSub = Keyboard.addListener('keyboardDidShow', (event) => {
      const keyboardTop = event.endCoordinates?.screenY;
      if (typeof keyboardTop !== 'number') {
        return;
      }
      keyboardTopRef.current = keyboardTop;
      updateOverlap();
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      keyboardTopRef.current = null;
      setAndroidKeyboardOverlap(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [updateOverlap]);

  return (
    <View
      ref={rootRef}
      onLayout={Platform.OS === 'android' ? updateOverlap : undefined}
      style={[{ flex: 1 }, style]}
    >
      {Platform.OS === 'ios' ? (
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          {children}
        </KeyboardAvoidingView>
      ) : (
        <View style={{ flex: 1, paddingBottom: androidKeyboardOverlap }}>
          {children}
        </View>
      )}
    </View>
  );
}

export function Screen({
  children,
  branded = true,
  refreshControl,
}: PropsWithChildren<{
  branded?: boolean;
  refreshControl?: ReactElement<RefreshControlProps>;
}>) {
  const { width, fontScale } = useWindowDimensions();
  const webShellActive = useWebShellActive();
  const horizontalPadding =
    width >= 900 ? 32 : width >= 600 ? 26 : width < 360 ? 14 : 18;
  const verticalGap = branded ? (width >= 600 ? 28 : 22) : 16;
  const maxWidth =
    webShellActive && width >= 980 ? 1160 : width >= 600 ? 760 : undefined;
  const content = (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      refreshControl={refreshControl}
      testID={refreshControl ? 'screen-pull-refresh' : undefined}
      style={webShellActive ? { backgroundColor: '#F8FAFC' } : undefined}
      contentContainerStyle={{
        flexGrow: 1,
        alignItems: 'center',
        paddingHorizontal: horizontalPadding,
        paddingTop: width >= 600 ? 28 : 18,
        paddingBottom: Math.max(32, 24 * fontScale),
      }}
    >
      <View
        style={{
          width: '100%',
          maxWidth,
          alignSelf: 'center',
          gap: verticalGap,
        }}
      >
        {branded && !webShellActive && <Brand />}
        {children}
      </View>
    </ScrollView>
  );

  return (
    <SafeAreaView
      className={webShellActive ? 'flex-1' : 'flex-1 bg-canvas'}
      style={webShellActive ? { backgroundColor: '#F8FAFC' } : undefined}
    >
      {!webShellActive && <GlassBackdrop />}
      <KeyboardAvoidView>{content}</KeyboardAvoidView>
    </SafeAreaView>
  );
}
export function Action({
  label,
  onPress,
  disabled = false,
  loading = false,
  variant = 'primary',
  withArrow,
  icon,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: 'primary' | 'secondary' | 'danger' | 'quiet';
  withArrow?: boolean;
  icon?: ComponentProps<typeof Ionicons>['name'];
}) {
  const reduced = useGlassMotion();
  const [scale] = useState(() => new Animated.Value(1));
  useEffect(() => () => scale.stopAnimation(), [scale]);
  const press = (value: number) => {
    scale.stopAnimation();
    if (reduced) {
      scale.setValue(1);
      return;
    }
    Animated.spring(scale, {
      toValue: value,
      speed: 32,
      bounciness: 3,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  };
  const blocked = disabled || loading;
  const background = variant === 'primary' ? '#FFCC25' : '#FFFFFF';
  const foreground = variant === 'danger' ? '#B91C1C' : '#202326';
  const showArrow = withArrow ?? false;
  return (
    <Animated.View style={[{ transform: [{ scale }] }, { width: '100%' }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: blocked, busy: loading }}
        disabled={blocked}
        onPress={onPress}
        onPressIn={() => press(0.975)}
        onPressOut={() => press(1)}
        className="active:opacity-80"
        style={{
          ...glassSurface,
          width: '100%',
          minHeight: variant === 'quiet' ? 44 : 52,
          borderRadius: 12,
          paddingHorizontal: 20,
          paddingVertical: 8,
          justifyContent: 'center',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          backgroundColor: background,
          borderWidth: variant === 'quiet' ? 0 : 1,
          borderColor:
            variant === 'danger'
              ? '#B91C1C'
              : variant === 'primary'
                ? '#FFCC25'
                : '#E5E7EB',
          opacity: blocked ? 0.55 : 1,
        }}
      >
        {variant !== 'quiet' && <GlassRim radius={30} />}
        {loading && <ActivityIndicator color={foreground} />}
        {!loading && (
          <Ionicons
            accessible={false}
            testID="action-icon"
            name={icon ?? actionIcon(label) ?? 'arrow-forward-circle-outline'}
            size={20}
            color={foreground}
          />
        )}
        <Text
          style={{
            color: foreground,
            flexShrink: 1,
          }}
          className="text-center text-base font-semibold"
        >
          {label}
        </Text>
        {showArrow && !loading && (
          <View
            accessible={false}
            style={{
              width: 28,
              height: 28,
              borderRadius: 14,
              backgroundColor: '#202326',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View
              style={{
                width: 10,
                height: 10,
                borderTopWidth: 2,
                borderRightWidth: 2,
                borderColor: '#FFFFFF',
                transform: [{ rotate: '45deg' }],
                marginRight: 4,
              }}
            />
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

export function Input({
  label,
  hint,
  error,
  style,
  onFocus,
  onBlur,
  ...props
}: TextInputProps & { label: string; hint?: string; error?: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <View
        style={[
          glassSurface,
          {
            borderRadius: 10,
            paddingHorizontal: 16,
            paddingTop: 8,
            paddingBottom: 5,
            borderColor: error ? '#D64545' : focused ? '#FFC928' : '#E8E8E8',
          },
        ]}
      >
        <GlassRim radius={20} />
        <Text style={{ fontSize: 12, color: '#202326' }}>{label}</Text>
        <TextInput
          {...props}
          accessibilityLabel={props.accessibilityLabel ?? label}
          placeholderTextColor="#737373"
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={[
            {
              minHeight: 40,
              padding: 0,
              paddingVertical: 3,
              fontSize: 16,
              fontWeight: '500',
              color: '#202326',
              textAlignVertical: props.multiline ? 'top' : 'center',
            },
            style,
          ]}
        />
      </View>
      {!!(error || hint) && (
        <Text
          accessibilityLiveRegion="polite"
          style={{
            color: error ? '#D64545' : '#737373',
            fontSize: 13,
          }}
        >
          {error || hint}
        </Text>
      )}
    </View>
  );
}

export function Select({
  label,
  value,
  options,
  onChange,
  placeholder = 'Choose an option',
  disabled = false,
  searchable = false,
  maxVisibleOptions,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  searchable?: boolean;
  maxVisibleOptions?: number;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = options.find((option) => option.value === value);
  const visible = options.filter((option) =>
    option.label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
  );
  return (
    <View style={{ gap: 8 }}>
      <AnimatedPressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selected?.label ?? placeholder}`}
        accessibilityHint="Opens the available options"
        accessibilityState={{ expanded: open, disabled }}
        disabled={disabled}
        onPress={() => {
          setOpen(!open);
          setQuery('');
        }}
        className="active:opacity-80"
        style={{
          ...glassSurface,
          minHeight: 52,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: open ? '#202326' : '#E5E7EB',
          paddingHorizontal: 16,
          paddingVertical: 8,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          backgroundColor: open ? '#E5E7EB' : '#FFFFFF',
          opacity: disabled ? 0.5 : undefined,
        }}
      >
        <GlassRim radius={18} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={{ fontSize: 12, color: '#202326' }}>{label}</Text>
          <Text
            style={{
              fontSize: 16,
              fontWeight: '500',
              color: selected ? '#202326' : '#202326',
            }}
          >
            {selected?.label ?? placeholder}
          </Text>
        </View>
        <Ionicons
          accessible={false}
          name={open ? 'chevron-up' : 'chevron-down'}
          size={20}
          color="#202326"
        />
      </AnimatedPressable>
      {open && !disabled && (
        <GlassReveal>
          <View
            style={{
              borderWidth: 1,
              borderColor: '#E5E7EB',
              borderRadius: 10,
              backgroundColor: '#FFFFFF',
              padding: 8,
              gap: 8,
            }}
          >
            {searchable && (
              <Input
                label={`Search ${label.toLowerCase()}`}
                value={query}
                onChangeText={setQuery}
                autoCapitalize="none"
                placeholder="Type to filter options"
              />
            )}
            <ScrollView
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              style={{ maxHeight: 240 }}
            >
              {visible.length === 0 && (
                <Text style={{ padding: 16, color: '#202326' }}>
                  No options found.
                </Text>
              )}
              {visible.slice(0, maxVisibleOptions).map((option) => (
                <AnimatedPressable
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityLabel={option.label}
                  accessibilityState={{ checked: option.value === value }}
                  onPress={() => {
                    onChange(option.value);
                    setOpen(false);
                    setQuery('');
                  }}
                  className="active:opacity-80"
                  style={{
                    minHeight: 48,
                    padding: 12,
                    borderRadius: 8,
                    flexDirection: 'row',
                    gap: 12,
                    alignItems: 'center',
                    backgroundColor:
                      option.value === value ? '#FFCC25' : 'transparent',
                  }}
                >
                  <Text style={{ flex: 1, color: '#202326', fontSize: 16 }}>
                    {option.label}
                  </Text>
                  {option.value === value && (
                    <Ionicons
                      accessible={false}
                      name="checkmark"
                      size={20}
                      color="#202326"
                    />
                  )}
                </AnimatedPressable>
              ))}
            </ScrollView>
            {!!maxVisibleOptions && visible.length > maxVisibleOptions && (
              <Text style={{ padding: 8, color: '#202326' }}>
                Showing the first {maxVisibleOptions} matches. Type to narrow
                your search.
              </Text>
            )}
            <Action
              label="Close options"
              variant="quiet"
              onPress={() => setOpen(false)}
            />
          </View>
        </GlassReveal>
      )}
    </View>
  );
}
export function Loading() {
  return <ActivityIndicator accessibilityLabel="Loading" color="#202326" />;
}
export function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <View className="gap-3 rounded-2xl border border-outline bg-surface p-6">
      <Text
        accessibilityRole="header"
        className="text-xl font-semibold text-ink"
      >
        {title}
      </Text>
      <Text className="text-base leading-6 text-muted">{description}</Text>
    </View>
  );
}
export function Placeholder({ title }: { title: string }) {
  return (
    <Screen>
      <EmptyState
        title={title}
        description="Not implemented — this feature is planned for a later phase. No live marketplace data is available."
      />
    </Screen>
  );
}
