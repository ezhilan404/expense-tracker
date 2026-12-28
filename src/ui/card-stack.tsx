import { useFocusEffect } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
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

type Motion = { front: SharedValue<number>; drag: SharedValue<number>; settle: SharedValue<number>; count: number };

/** How far down the front card travels before it's gone. */
const EXIT = HEIGHT * 0.85;

/** How far the front card has been swiped away, from 0 to 1. */
const progress = (drag: number) => {
  'worklet';
  return Math.min(1, Math.max(0, drag) / EXIT);
};

function Card({ card, index, motion }: { card: StackCard; index: number; motion: Motion }) {
  const { front, drag, settle, count } = motion;
  const colors = cards[card.color] ?? cards.slate;

  // 0 is the front card, 1 the one behind it. While the front card leaves, the others move up smoothly.
  const depth = useDerivedValue(() => {
    const place = (index - front.value + count) % count;
    return place === 0 ? 0 : place - progress(drag.value);
  });

  const body = useAnimatedStyle(() => {
    const place = (index - front.value + count) % count;
    const d = depth.value;
    // The card that just left comes back quietly at the end of the stack.
    const returning = place === count - 1 && count > 1 ? settle.value : 1;
    const leaving = place === 0 ? progress(drag.value) : 0;
    const lift = interpolate(d, [0, 1, 2], [0, PEEK, PEEK + PEEK_MORE], Extrapolation.CLAMP);
    return {
      zIndex: count - place,
      // The front card fades near the end of its way down, so it never lands on the list below.
      opacity: interpolate(d, [2, 3], [1, 0], Extrapolation.CLAMP) * returning * interpolate(leaving, [0.45, 1], [1, 0], Extrapolation.CLAMP),
      transform: [
        { translateY: (place === 0 ? drag.value : 0) - lift + (1 - returning) * 24 },
        { scale: interpolate(d, [0, 1, 2], [1, 0.945, 0.89], Extrapolation.CLAMP) * (1 - leaving * 0.06) },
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

function Dot({ index, motion }: { index: number; motion: Motion }) {
  const { front, drag, count } = motion;
  const style = useAnimatedStyle(() => {
    const p = progress(drag.value);
    const on = index === front.value ? 1 - p : index === (front.value + 1) % count ? p : 0;
    return { height: 6 + on * 12, opacity: 0.35 + on * 0.65 };
  });
  return <Animated.View style={[styles.dot, style]} />;
}

/**
 * The wallet: swipe the front card down and the next account comes forward.
 * Swiping up still scrolls the page, and so does swiping down until the page is back at the top.
 */
export function CardStack({ items, atTop }: { items: StackCard[]; atTop: boolean }) {
  const front = useSharedValue(0);
  const drag = useSharedValue(0);
  const settle = useSharedValue(1);
  const moving = useSharedValue(false);
  const [current, setCurrent] = useState(0);
  const count = items.length;
  const motion: Motion = { front, drag, settle, count };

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

  const sendToBack = (velocity: number) => {
    'worklet';
    moving.value = true;
    const duration = Math.max(150, Math.min(280, ((EXIT - drag.value) / Math.max(700, velocity)) * 1000));
    drag.value = withTiming(EXIT, { duration, easing: Easing.out(Easing.quad) }, (finished) => {
      if (!finished) return;
      front.value = (front.value + 1) % count;
      drag.value = 0;
      settle.value = 0;
      settle.value = withTiming(1, { duration: 240, easing: Easing.out(Easing.cubic) });
      moving.value = false;
      scheduleOnRN(setCurrent, front.value);
    });
  };

  const pan = usePanGesture({
    enabled: count > 1 && atTop,
    // Android starts scrolling after 8, so a downward swipe has to be claimed before that.
    activeOffsetY: [-10_000, 5],
    failOffsetY: [-8, 10_000],
    failOffsetX: [-24, 24],
    onUpdate: (e) => {
      'worklet';
      if (!moving.value) drag.value = Math.max(0, Math.min(EXIT, e.translationY));
    },
    onDeactivate: (e) => {
      'worklet';
      if (moving.value) return;
      const flung = e.velocityY > 500 && e.translationY > 20;
      if (!e.canceled && (flung || e.translationY > EXIT * 0.38)) sendToBack(e.velocityY);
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
          accessibilityHint={count > 1 ? 'Swipe down to see your other accounts' : undefined}
          accessibilityActions={count > 1 ? [{ name: 'increment', label: 'Next account' }] : undefined}
          accessibilityRole={count > 1 ? 'adjustable' : undefined}
          onAccessibilityAction={() => {
            front.value = (current + 1) % count;
            setCurrent((current + 1) % count);
          }}
          style={{ height: HEIGHT + lift, paddingTop: lift }}
        >
          {items.map((card, i) => <Card key={card.id} card={card} index={i} motion={motion} />)}
          {count > 1 && (
            <View pointerEvents="none" style={styles.dots}>
              {items.map((card, i) => <Dot key={card.id} index={i} motion={motion} />)}
            </View>
          )}
        </View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { position: 'absolute', left: 0, right: 0, bottom: 0, height: HEIGHT, borderRadius: 24, borderWidth: 1, paddingHorizontal: 21, paddingTop: 15, paddingBottom: 18, transformOrigin: 'top' },
  top: { height: 30, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  dots: { position: 'absolute', right: 9, bottom: 0, height: HEIGHT, justifyContent: 'center', gap: 5, zIndex: 100 },
  dot: { width: 5, borderRadius: 3, backgroundColor: fixed.goldFill },
});
