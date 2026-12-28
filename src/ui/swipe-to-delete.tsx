import { createContext, useContext, useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { StyleSheet, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, Extrapolation, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Icon } from './icons';
import { fixed } from './theme';

const SwipedRecently = createContext<RefObject<boolean> | null>(null);

/** Wraps a row's tap so that finishing a swipe never also opens the row. */
export function useTapUnlessSwiped(onTap: () => void): () => void {
  const swiped = useContext(SwipedRecently);
  return () => {
    if (!swiped?.current) onTap();
  };
}

const ease = Easing.bezier(0.2, 0, 0, 1);

/**
 * A row that follows the finger. Let go past a third of the way, or flick it, and it slides off
 * while the rows below close the gap. Otherwise it springs back.
 */
export function SwipeToDelete({ children, onDelete, appear }: { children: ReactNode; onDelete: () => void; appear?: boolean }) {
  const { width } = useWindowDimensions();
  const x = useSharedValue(0);
  const height = useSharedValue(0);
  /** 1 is fully open. It closes on delete and opens again after Undo. */
  const open = useSharedValue(appear ? 0 : 1);
  const leaving = useSharedValue(false);
  const past = -width * 0.33;
  const swiped = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const swipeStarted = () => {
    clearTimeout(timer.current);
    swiped.current = true;
  };
  const swipeEnded = () => {
    timer.current = setTimeout(() => (swiped.current = false), 150);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (appear) open.value = withTiming(1, { duration: 260, easing: ease });
  }, [appear, open]);

  const pan = usePanGesture({
    activeOffsetX: [-14, 10_000],
    failOffsetY: [-12, 12],
    onActivate: () => {
      'worklet';
      scheduleOnRN(swipeStarted);
    },
    onFinalize: () => {
      'worklet';
      scheduleOnRN(swipeEnded);
    },
    onUpdate: (e) => {
      'worklet';
      if (!leaving.value) x.value = Math.min(0, e.translationX);
    },
    onDeactivate: (e) => {
      'worklet';
      if (leaving.value) return;
      const flung = e.velocityX < -900 && e.translationX < -40;
      if (e.canceled || (!flung && e.translationX > past)) {
        x.value = withSpring(0, { damping: 28, stiffness: 300, overshootClamping: true });
        return;
      }
      leaving.value = true;
      const duration = Math.max(140, Math.min(260, ((width + e.translationX) / Math.max(1200, -e.velocityX)) * 1000));
      x.value = withTiming(-width, { duration, easing: Easing.out(Easing.quad) }, () => {
        open.value = withTiming(0, { duration: 220, easing: ease }, (finished) => {
          if (finished) scheduleOnRN(onDelete);
        });
      });
    },
  });

  const wrap = useAnimatedStyle(() => {
    // Until the row has been measured it takes its natural height.
    if (open.value === 1 || height.value === 0) return { height: 'auto', opacity: open.value };
    return { height: height.value * open.value, opacity: x.value < 0 ? 1 : open.value };
  });
  const row = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  const red = useAnimatedStyle(() => ({ width: -x.value, opacity: interpolate(x.value, [-40, -4], [1, 0], Extrapolation.CLAMP) }));
  const bin = useAnimatedStyle(() => ({
    opacity: interpolate(x.value, [-70, -24], [1, 0], Extrapolation.CLAMP),
    transform: [{ scale: interpolate(x.value, [past, past + 30, 0], [1.2, 0.95, 0.7], Extrapolation.CLAMP) }],
  }));

  const measure = (e: LayoutChangeEvent) => {
    height.value = e.nativeEvent.layout.height;
  };

  return (
    <Animated.View style={[{ overflow: 'hidden' }, wrap]}>
      <Animated.View style={[styles.red, red]}>
        <Animated.View style={[styles.bin, bin]}><Icon name="bin" color={fixed.white} size={24} /></Animated.View>
      </Animated.View>
      <GestureDetector gesture={pan}>
        <Animated.View style={row}>
          <SwipedRecently.Provider value={swiped}>
            <View onLayout={measure}>{children}</View>
          </SwipedRecently.Provider>
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  red: { position: 'absolute', right: 0, top: 1, bottom: 1, borderRadius: 14, overflow: 'hidden', backgroundColor: fixed.delete, justifyContent: 'center' },
  bin: { position: 'absolute', right: 22 },
});
