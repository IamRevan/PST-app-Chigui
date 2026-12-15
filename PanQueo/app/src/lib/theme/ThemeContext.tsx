import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DarkTheme, DefaultTheme } from '@react-navigation/native';
import type { Theme } from '@react-navigation/native';
import { lightColors, darkColors } from './index';
import type { ThemeColors } from './index';

export const THEME_STORAGE_KEY = '@panqueo_theme_mode';

export type ThemeMode = 'light' | 'dark';

export interface ThemeContextValue {
  mode: ThemeMode;
  isDark: boolean;
  colors: ThemeColors;
  setMode: (nextMode: ThemeMode) => Promise<void>;
  toggleTheme: () => Promise<void>;
  navigationTheme: Theme;
}

const buildNavigationTheme = (isDark: boolean, palette: ThemeColors): Theme => {
  const base = isDark ? DarkTheme : DefaultTheme;
  return {
    ...base,
    dark: isDark,
    colors: {
      ...base.colors,
      primary: palette.primary,
      background: palette.background,
      card: palette.surfaceContainerLowest,
      text: palette.onSurface,
      border: palette.borderWarm,
      notification: palette.error,
    },
  };
};

const defaultContextValue: ThemeContextValue = {
  mode: 'light',
  isDark: false,
  colors: lightColors,
  setMode: async () => {},
  toggleTheme: async () => {},
  navigationTheme: buildNavigationTheme(false, lightColors),
};

const ThemeContext = createContext<ThemeContextValue>(defaultContextValue);

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const [mode, setModeState] = useState<ThemeMode>('light');

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(THEME_STORAGE_KEY);
        if (mounted && (saved === 'light' || saved === 'dark')) {
          setModeState(saved);
        }
      } catch {
        // Ignore storage read errors and keep default light mode
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const setMode = useCallback(async (nextMode: ThemeMode) => {
    const normalized: ThemeMode = nextMode === 'dark' ? 'dark' : 'light';
    setModeState(normalized);
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const toggleTheme = useCallback(async () => {
    setModeState((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch(() => {});
      return next;
    });
  }, []);

  const value = useMemo<ThemeContextValue>(() => {
    const isDark = mode === 'dark';
    const activeColors = isDark ? darkColors : lightColors;
    return {
      mode,
      isDark,
      colors: activeColors,
      setMode,
      toggleTheme,
      navigationTheme: buildNavigationTheme(isDark, activeColors),
    };
  }, [mode, setMode, toggleTheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};

export const useTheme = (): ThemeContextValue => useContext(ThemeContext);
