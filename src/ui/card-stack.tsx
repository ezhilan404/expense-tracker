import { useFocusEffect } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, Extrapolation, interpolate, useAnimatedStyle, useDerivedValue, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Txt } from './kit';
import { cards, fixed } from './theme';

export type StackCard = {
  id: string;
  color: string;
  /** Shown top left, whether the card is in front or behind. */
  title: string;
  /** Shown top right while the card is behind another one. */
  amount: string;
  /** Shown when the card is in front. */
  front: ReactNode;
};

const HEIGHT = 208;
/** How much of the next card shows above the front one, and of the one behind that. */
const PEEK = 60;
const PEEK_MORE = 12;

type Motion = { front: SharedValue<number>; drag: SharedValue<number>; settle: SharedValue<number>; width: number; count: number };

/** How far the front card has been swiped away, from 0 to 1. */
const progress = (drag: number, width: number) => {
  'worklet';
  return Math.min(1, Math.abs(drag) / (width * 0.6));
};

function Card({ card, index, motion }: { card: StackCard; index: number; motion: Motion }) {
  const { front, drag, settle, width, count } = motion;
  const colors = cards[card.color] ?? cards.slate;

  // 0 is the front card, 1 the one behind it. While the front card leaves, the others move up smoothly.
  const depth = useDerivedValue(() => {
    const place = (index - front.value + count) % count;
    return place === 0 ? 0 : place - progress(drag.value, width);
  });

  const body = useAnimatedStyle(() => {
    const place = (index - front.value + count) % count;
    const d = depth.value;
    // The card that just left comes back quietly at the end of the stack.
    const returning = place === count - 1 && count > 1 ? settle.value : 1;
    return {
      zIndex: count - place,
      opacity: interpolate(d, [2, 3], [1, 0], Extrapolation.CLAMP) * returning,
      transform: [
        { translateX: place === 0 ? drag.value : 0 },
        { translateY: -interpolate(d, [0, 1, 2], [0, PEEK, PEEK + PEEK_MORE], Extrapolation.CLAMP) + (1 - returning) * 24 },
        { rotateZ: `${place === 0 ? (drag.value / width) * 5 : 0}deg` },
        { scale: interpolate(d, [0, 1, 2], [1, 0.945, 0.89], Extrapolation.CLAMP) },
      ],
    };
  });
  const behind = useAnimatedStyle(() => ({ opacity: interpolate(depth.value, [0.3, 0.8], [0, 1], Extrapolation.CLAMP) }));
  const inFront = useAnimatedStyle(() => ({ opacity: interpolate(depth.value, [0.2, 0.7], [1, 0], Extrapolation.CLAMP) }));

  return (
    <Animated.View style={[styles.card, { backgroundColor: colors.fill, borderColor: colors.edge }, body]}>
      <View style={styles.top}>
        <Txt color={colors.soft} numberOfLines={1} style={{ flexShrink: 1 }}>{card.title}</Txt>
        <Animated.View style={behind}>
          <Txt size={20} weight={500} color={fixed.white}>{card.amount}</Txt>
        </Animated.View>
      </View>
      <Animated.View style={[{ flex: 1 }, inFront]}>{card.front}</Animated.View>
    </Animated.View>
  );
}

function Dot({ index, motion, color }: { index: number; motion: Motion; color: string }) {
  const { front, drag, width, count } = motion;
  const style = useAnimatedStyle(() => {
    const p = progress(drag.value, width);
    const on = index === front.value ? 1 - p : index === (front.value + 1) % count ? p : 0;
    return { width: 6 + on * 12, opacity: 0.35 + on * 0.65 };
  });
  return <Animated.View style={[styles.dot, { backgroundColor: color }, style]} />;
}

/** The wallet: swipe the front card away in either direction and the next account comes forward. */
export function CardStack({ items, dotColor }: { items: StackCard[]; dotColor: string }) {
  const { width } = useWindowDimensions();
  const front = useSharedValue(0);
  const drag = useSharedValue(0);
  const settle = useSharedValue(1);
  const moving = useSharedValue(false);
  const [current, setCurrent] = useState(0);
  const count = items.length;
  const motion: Motion = { front, drag, settle, width, count };

  // Home always opens on the weekly cash card.
  useFocusEffect(
    useCallback(
      () => () => {
        front.value = 0;
        drag.value = 0;
        settle.value = 1;
        moving.value = false;
        setCurrent(0);
      },
      [front, drag, settle, moving],
    ),
  );

  const sendToBack = (direction: number, velocity: number) => {
    'worklet';
    moving.value = true;
    const target = direction * width * 1.1;
    const remaining = Math.abs(target - drag.value);
    const duration = Math.max(160, Math.min(300, (remaining / Math.max(900, Math.abs(velocity))) * 1000));
    drag.value = withTiming(target, { duration, easing: Easing.out(Easing.cubic) }, (finished) => {
      if (!finished) return;
      front.value = (front.value + 1) % count;
      drag.value = 0;
      settle.value = 0;
      settle.value = withTiming(1, { duration: 220, easing: Easing.out(Easing.cubic) });
      moving.value = false;
      scheduleOnRN(setCurrent, front.value);
    });
  };

  const pan = usePanGesture({
    enabled: count > 1,
    activeOffsetX: [-12, 12],
    failOffsetY: [-14, 14],
    onUpdate: (e) => {
      'worklet';
      if (!moving.value) drag.value = e.translationX;
    },
    onDeactivate: (e) => {
      'worklet';
      if (moving.value) return;
      const flung = Math.abs(e.velocityX) > 600 && Math.sign(e.velocityX) === Math.sign(e.translationX);
      if (!e.canceled && (flung || Math.abs(e.translationX) > width * 0.28)) sendToBack(Math.sign(e.translationX) || 1, e.velocityX);
      else drag.value = withSpring(0, { damping: 26, stiffness: 260, overshootClamping: true });
    },
  });

  const lift = count > 2 ? PEEK + PEEK_MORE : count > 1 ? PEEK : 0;
  const shown = items[current] ?? items[0];
  return (
    <View>
      <GestureDetector gesture={pan}>
        <View
          accessible
          accessibilityLabel={`${shown.title}, ${shown.amount}`}
          accessibilityHint={count > 1 ? 'Swipe to see your other accounts' : undefined}
          accessibilityActions={count > 1 ? [{ name: 'increment', label: 'Next account' }] : undefined}
          accessibilityRole={count > 1 ? 'adjustable' : undefined}
          onAccessibilityAction={() => {
            front.value = (current + 1) % count;
            setCurrent((current + 1) % count);
          }}
          style={{ height: HEIGHT + lift, paddingTop: lift }}
        >
          {items.map((card, i) => <Card key={card.id} card={card} index={i} motion={motion} />)}
        </View>
      </GestureDetector>
      {count > 1 && (
        <View style={styles.dots} importantForAccessibility="no-hide-descendants">
          {items.map((card, i) => <Dot key={card.id} index={i} motion={motion} color={dotColor} />)}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { position: 'absolute', left: 0, right: 0, bottom: 0, height: HEIGHT, borderRadius: 24, borderWidth: 1, paddingHorizontal: 21, paddingTop: 15, paddingBottom: 18, transformOrigin: 'top' },
  top: { height: 30, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 14 },
  dot: { height: 6, borderRadius: 3 },
});
