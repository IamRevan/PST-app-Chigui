import { useEffect } from 'react';
import { registerRootComponent } from 'expo';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  useFonts,
  Poppins_500Medium,
  Poppins_600SemiBold,
  Poppins_700Bold,
} from '@expo-google-fonts/poppins';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
} from '@expo-google-fonts/inter';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './src/lib/queryClient';
import {
  startOfflineQueueSync,
  subscribeOfflineQueueEvents,
} from './src/lib/offlineQueue';
import { AuthProvider } from './src/auth/AuthContext';
import { CurrencyProvider } from './src/lib/currency';
import { ThemeProvider, useTheme } from './src/lib/theme/ThemeContext';
import { ToastProvider, useToast } from './src/components/ui/Toast';
import { AppNavigator } from './src/navigation/AppNavigator';

function OfflineQueueBridge() {
  const { showToast } = useToast();

  useEffect(() => {
    const stopSync = startOfflineQueueSync();
    const unsubEvents = subscribeOfflineQueueEvents((event) => {
      if (event.type === 'synced') {
        showToast(event.message, 'success');
      } else if (event.type === 'sync_error') {
        showToast(event.message, 'error');
      }
    });
    return () => {
      unsubEvents();
      stopSync();
    };
  }, [showToast]);

  return null;
}

function AppContent() {
  const { isDark, colors, navigationTheme } = useTheme();

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider style={{ flex: 1, backgroundColor: colors.background }}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <ToastProvider>
          <OfflineQueueBridge />
          <AuthProvider>
            <CurrencyProvider>
              <AppNavigator theme={navigationTheme} />
            </CurrencyProvider>
          </AuthProvider>
        </ToastProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

export default function App() {
  // Carga de fuentes de marca (Inter + Poppins) antes de renderizar.
  // Expo mantiene el splash nativo visible mientras fontsLoaded es false.
  const [fontsLoaded, fontError] = useFonts({
    Poppins_500Medium,
    Poppins_600SemiBold,
    Poppins_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  if (!fontsLoaded && !fontError) {
    return <StatusBar style="dark" />;
  }

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <AppContent />
      </ThemeProvider>
    </QueryClientProvider>
  );
}

registerRootComponent(App);
