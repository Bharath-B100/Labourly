import { useEffect, useState, type PropsWithChildren } from 'react';
import { AccessibilityInfo, Animated, Platform, View } from 'react-native';

export function useGlassMotion() {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    if (typeof process !== 'undefined' && process.env?.JEST_WORKER_ID) {
      return;
    }
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (mounted) setReduced(value);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      setReduced,
    );
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);
  return reduced;
}

export function GlassReveal({ children }: PropsWithChildren) {
  const reduced = useGlassMotion();
  const [progress] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduced) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 180,
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start();
    return () => animation.stop();
  }, [progress, reduced]);
  return (
    <Animated.View
      style={{
        opacity: progress,
        transform: [
          {
            translateY: progress.interpolate({
              inputRange: [0, 1],
              outputRange: [6, 0],
            }),
          },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}

/** Decorative reflections only; never intercept taps or screen-reader focus. */
export function GlassHighlight() {
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        position: 'absolute',
        top: 2,
        left: 3,
        right: 3,
        height: '45%',
        borderTopWidth: 1,
        borderColor: '#FFFFFF',
        borderRadius: 20,
        backgroundColor: '#FFFFFF',
      }}
    />
  );
}
