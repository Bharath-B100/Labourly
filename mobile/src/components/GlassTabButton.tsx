import type { ComponentProps } from 'react';
import { useEffect, useState } from 'react';
import {
  Animated,
  Platform,
  View,
  Text,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PlatformPressable } from 'expo-router/react-navigation';
import { useGlassMotion } from './glass';

export function TabIcon({
  name,
  color,
  focused,
}: {
  name: ComponentProps<typeof Ionicons>['name'];
  color: ComponentProps<typeof Ionicons>['color'];
  focused: boolean;
}) {
  return (
    <View
      style={{
        width: 48,
        height: 28,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: focused ? '#FFC928' : 'transparent',
      }}
    >
      <Ionicons name={name} size={22} color={focused ? '#202124' : color} />
    </View>
  );
}
/** Forward all navigation events, including tabPress and the draft exit guard. */
export function GlassTabButton({
  style,
  onPressIn,
  onPressOut,
  ...props
}: ComponentProps<typeof PlatformPressable>) {
  const reduced = useGlassMotion();
  const [scale] = useState(() => new Animated.Value(1));
  useEffect(() => () => scale.stopAnimation(), [scale]);
  const animate = (value: number) => {
    scale.stopAnimation();
    if (reduced) {
      scale.setValue(1);
      return;
    }
    Animated.spring(scale, {
      toValue: value,
      speed: 32,
      bounciness: 2,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  };
  const selected =
    props.accessibilityState?.selected ?? props['aria-selected'] ?? false;
  return (
    <Animated.View style={{ flex: 1, transform: [{ scale }] }}>
      <PlatformPressable
        {...props}
        onPressIn={(event) => {
          animate(0.975);
          onPressIn?.(event);
        }}
        onPressOut={(event) => {
          animate(1);
          onPressOut?.(event);
        }}
        style={[
          style,
          {
            minHeight: 48,
            borderTopWidth: 2.5,
            borderTopColor: selected ? '#FFC928' : 'transparent',
          },
        ]}
      />
    </Animated.View>
  );
}

/** Short visual labels at large text sizes; the tab retains its full accessibility label. */
export function CustomerTabLabel({
  label,
  focused = true,
}: {
  label: string;
  focused?: boolean;
}) {
  const { fontScale } = useWindowDimensions();
  const compact: Record<string, string> = {
    Home: 'Hub',
    Workers: 'Crew',
    Profile: 'You',
  };
  return (
    <Text
      numberOfLines={1}
      style={{
        fontSize: 11,
        fontWeight: focused ? '700' : '600',
        color: focused ? '#202124' : '#737373',
        textAlign: 'center',
        marginTop: 2,
      }}
    >
      {fontScale >= 1.5 ? (compact[label] ?? label) : label}
    </Text>
  );
}
