import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DarkTheme, DefaultTheme } from '@react-navigation/native';
import { lightColors, darkColors } from './index';

export const THEME_STORAGE_KEY = '@panqueo_theme_mode';

const buildNavigationTheme = (isDark, palette) => {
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

const defaultContextValue = {
  mode: 'light',
  isDark: false,
  colors: lightColors,
  setMode: async () => {},
  toggleTheme: async () => {},
  navigationTheme: buildNavigationTheme(false, lightColors),
};

const ThemeContext = createContext(defaultContextValue);

export const ThemeProvider = ({ children }) => {
  const [mode, setModeState] = useState('light');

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

  const setMode = useCallback(async (nextMode) => {
    const normalized = nextMode === 'dark' ? 'dark' : 'light';
    setModeState(normalized);
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const toggleTheme = useCallback(async () => {
    setModeState((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch(() => {});
      return next;
    });
  }, []);

  const value = useMemo(() => {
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

export const useTheme = () => useContext(ThemeContext);
