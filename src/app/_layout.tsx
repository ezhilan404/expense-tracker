import { Poppins_400Regular } from '@expo-google-fonts/poppins/400Regular';
import { Poppins_500Medium } from '@expo-google-fonts/poppins/500Medium';
import { Poppins_600SemiBold } from '@expo-google-fonts/poppins/600SemiBold';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AppDataProvider, useApp } from '../state/app-data';
import { useNotifications } from '../state/use-notifications';
import { AppLock } from '../ui/app-lock';

void SplashScreen.preventAutoHideAsync();

function Screens() {
  const { settings, theme } = useApp();
  const ready = settings.startedOn !== null;
  useNotifications();

  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

  return (
    <>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.background } }}>
        <Stack.Protected guard={!ready}>
          <Stack.Screen name="start" />
        </Stack.Protected>
        <Stack.Protected guard={ready}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="categories" />
          <Stack.Screen name="bills" />
          <Stack.Screen name="import" />
          <Stack.Screen name="bill" options={{ animation: 'slide_from_bottom' }} />
          <Stack.Screen name="spend" options={{ animation: 'slide_from_bottom' }} />
        </Stack.Protected>
      </Stack>
      <AppLock />
    </>
  );
}

function Problem({ error, retry }: { error: string; retry: () => void }) {
  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 12, backgroundColor: '#0A0D0C' }}>
      <Text style={{ color: '#F0F4F1', fontSize: 22 }}>Your data couldn’t be opened</Text>
      <Text style={{ color: '#A3AFA9', fontSize: 15, lineHeight: 23 }}>Nothing has been deleted. {error}</Text>
      <Pressable accessibilityRole="button" onPress={retry} style={{ height: 52, justifyContent: 'center' }}>
        <Text style={{ color: '#E9C98A', fontSize: 16 }}>Try again</Text>
      </Pressable>
    </View>
  );
}

export default function RootLayout() {
  const [loaded, fontError] = useFonts({ Poppins_400Regular, Poppins_500Medium, Poppins_600SemiBold });
  if (!loaded && !fontError) return null;
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppDataProvider fallback={(error, retry) => (error ? <Problem error={error} retry={retry} /> : null)}>
        <Screens />
      </AppDataProvider>
    </GestureHandlerRootView>
  );
}
