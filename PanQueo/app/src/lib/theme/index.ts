// Familias de fuente cargadas en App.tsx via @expo-google-fonts.
// En @expo-google-fonts 0.4.x los exports son assets (require del .ttf),
// no strings; las fuentes se registran con el NOMBRE de la clave pasada a
// useFonts (ver App.tsx), asi que fontFamily debe ser ese nombre en string.
// En Android se debe referenciar la variante exacta (no 'Poppins' generico)
// para que fontWeight no caiga a la regular.

export const fonts = {
  poppinsMedium: 'Poppins_500Medium',
  poppinsSemiBold: 'Poppins_600SemiBold',
  poppinsBold: 'Poppins_700Bold',
  interRegular: 'Inter_400Regular',
  interMedium: 'Inter_500Medium',
  interSemiBold: 'Inter_600SemiBold',
  interBold: 'Inter_700Bold',
} as const;

export interface ThemeColors {
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  primaryFixed: string;
  primaryFixedDim: string;
  onPrimaryFixed: string;
  onPrimaryFixedVariant: string;
  inversePrimary: string;
  secondary: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  secondaryFixed: string;
  secondaryFixedDim: string;
  onSecondaryFixed: string;
  onSecondaryFixedVariant: string;
  tertiary: string;
  onTertiary: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
  tertiaryFixed: string;
  tertiaryFixedDim: string;
  onTertiaryFixed: string;
  onTertiaryFixedVariant: string;
  error: string;
  onError: string;
  errorContainer: string;
  onErrorContainer: string;
  surface: string;
  surfaceDim: string;
  surfaceBright: string;
  surfaceContainerLowest: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;
  onSurface: string;
  onSurfaceVariant: string;
  inverseSurface: string;
  inverseOnSurface: string;
  outline: string;
  outlineVariant: string;
  background: string;
  onBackground: string;
  surfaceVariant: string;
  borderWarm: string;
  surfaceTint: string;
  white: string;
  black: string;
  border: string;
  borderStrong: string;
  successBg: string;
  warnBg: string;
  infoBg: string;
  dangerBg: string;
  accentText: string;
  metricBg1: string;
  metricBorder1: string;
  metricText1: string;
  metricBg2: string;
  metricBorder2: string;
  metricText2: string;
  metricBg3: string;
  metricBorder3: string;
  metricText3: string;
  metricBg4: string;
  metricBorder4: string;
  metricText4: string;
  filterActive: string;
  filterInactive: string;
  pillBg: string;
  pillText: string;
  pendiente: string;
  pendienteBg: string;
  enCocina: string;
  enCocinaBg: string;
  listo: string;
  listoBg: string;
  entregado: string;
  entregadoBg: string;
}

export const lightColors: ThemeColors = {
  primary: '#785900',
  onPrimary: '#ffffff',
  primaryContainer: '#ffc107',
  onPrimaryContainer: '#261a00',
  primaryFixed: '#ffdf9e',
  primaryFixedDim: '#fabd00',
  onPrimaryFixed: '#261a00',
  onPrimaryFixedVariant: '#5b4300',
  inversePrimary: '#fabd00',
  secondary: '#625f4d',
  onSecondary: '#ffffff',
  secondaryContainer: '#e6e0c9',
  onSecondaryContainer: '#676351',
  secondaryFixed: '#e9e2cc',
  secondaryFixedDim: '#ccc6b1',
  onSecondaryFixed: '#1e1c0e',
  onSecondaryFixedVariant: '#4a4737',
  tertiary: '#006e1c',
  onTertiary: '#ffffff',
  tertiaryContainer: '#7ce17b',
  onTertiaryContainer: '#006419',
  tertiaryFixed: '#94f990',
  tertiaryFixedDim: '#78dc77',
  onTertiaryFixed: '#002204',
  onTertiaryFixedVariant: '#005313',
  error: '#ba1a1a',
  onError: '#ffffff',
  errorContainer: '#ffdad6',
  onErrorContainer: '#93000a',
  surface: '#fcf9f8',
  surfaceDim: '#dcd9d9',
  surfaceBright: '#fcf9f8',
  surfaceContainerLowest: '#ffffff',
  surfaceContainerLow: '#f6f3f2',
  surfaceContainer: '#f0eded',
  surfaceContainerHigh: '#eae7e7',
  surfaceContainerHighest: '#e5e2e1',
  onSurface: '#1b1c1c',
  onSurfaceVariant: '#4f4632',
  inverseSurface: '#303030',
  inverseOnSurface: '#f3f0ef',
  outline: '#827660',
  outlineVariant: '#d4c5ab',
  background: '#fcf9f8',
  onBackground: '#1b1c1c',
  surfaceVariant: '#e5e2e1',
  borderWarm: '#e8e1d5',
  surfaceTint: '#785900',
  white: '#ffffff',
  black: '#000000',
  // Semantic tokens aligned with PanQueo Web
  border: '#82766038',
  borderStrong: '#78590057',
  successBg: '#e8f5e9',
  warnBg: '#fff8e1',
  infoBg: '#e3f2fd',
  dangerBg: '#ffebee',
  accentText: '#785900',
  // Semantic tokens from prototypes
  metricBg1: '#FFF8E1',
  metricBorder1: '#FFF1C1',
  metricText1: '#785900',
  metricBg2: '#FFEBEE',
  metricBorder2: '#FFCDD2',
  metricText2: '#C62828',
  metricBg3: '#E3F2FD',
  metricBorder3: '#BBDEFB',
  metricText3: '#1565C0',
  metricBg4: '#E8F5E9',
  metricBorder4: '#C8E6C9',
  metricText4: '#2E7D32',
  filterActive: '#ffc107',
  filterInactive: '#e5e2e1',
  pillBg: '#FFF8E1',
  pillText: '#785900',
  // Status colors from orders (WCAG AA >= 4.5:1 on light tints)
  pendiente: '#8c5300',
  pendienteBg: '#FFF8E1',
  enCocina: '#0D47A1',
  enCocinaBg: '#E3F2FD',
  listo: '#1B5E20',
  listoBg: '#E8F5E9',
  entregado: '#424242',
  entregadoBg: '#F5F5F5',
};

export const darkColors: ThemeColors = {
  primary: '#fabd00',
  onPrimary: '#261a00',
  primaryContainer: '#ffc107',
  onPrimaryContainer: '#261a00',
  primaryFixed: '#ffdf9e',
  primaryFixedDim: '#fabd00',
  onPrimaryFixed: '#261a00',
  onPrimaryFixedVariant: '#5b4300',
  inversePrimary: '#785900',
  secondary: '#ccc6b1',
  onSecondary: '#333122',
  secondaryContainer: '#4a4737',
  onSecondaryContainer: '#e9e2cc',
  secondaryFixed: '#e9e2cc',
  secondaryFixedDim: '#ccc6b1',
  onSecondaryFixed: '#1e1c0e',
  onSecondaryFixedVariant: '#4a4737',
  tertiary: '#7ce17b',
  onTertiary: '#00390a',
  tertiaryContainer: '#005313',
  onTertiaryContainer: '#94f990',
  tertiaryFixed: '#94f990',
  tertiaryFixedDim: '#78dc77',
  onTertiaryFixed: '#002204',
  onTertiaryFixedVariant: '#005313',
  error: '#ff8a80',
  onError: '#690005',
  errorContainer: '#4a1714',
  onErrorContainer: '#ffdad6',
  surface: '#141310',
  surfaceDim: '#141310',
  surfaceBright: '#383329',
  surfaceContainerLowest: '#1e1c17',
  surfaceContainerLow: '#221f19',
  surfaceContainer: '#262319',
  surfaceContainerHigh: '#2c2820',
  surfaceContainerHighest: '#332e24',
  onSurface: '#ece7de',
  onSurfaceVariant: '#c9c2b5',
  inverseSurface: '#ece7de',
  inverseOnSurface: '#1e1c17',
  outline: '#8d8168',
  outlineVariant: '#3f382b',
  background: '#141310',
  onBackground: '#ece7de',
  surfaceVariant: '#332e24',
  borderWarm: '#3a3428',
  surfaceTint: '#fabd00',
  white: '#ffffff',
  black: '#000000',
  // Semantic tokens aligned with PanQueo Web
  border: '#ffffff1a',
  borderStrong: '#fabd0061',
  successBg: '#182c1b',
  warnBg: '#2d2512',
  infoBg: '#182533',
  dangerBg: '#311a1a',
  accentText: '#fabd00',
  // Semantic tokens (dark mode parity with PanQueo Web)
  metricBg1: '#2d2512',
  metricBorder1: '#4a3b18',
  metricText1: '#fabd00',
  metricBg2: '#311a1a',
  metricBorder2: '#592626',
  metricText2: '#ff8a80',
  metricBg3: '#182533',
  metricBorder3: '#253d56',
  metricText3: '#82b1ff',
  metricBg4: '#182c1b',
  metricBorder4: '#264a2b',
  metricText4: '#7ce17b',
  filterActive: '#ffc107',
  filterInactive: '#2c2820',
  pillBg: '#2d2512',
  pillText: '#fabd00',
  // Status colors for dark mode
  pendiente: '#ffca28',
  pendienteBg: '#2d2512',
  enCocina: '#82b1ff',
  enCocinaBg: '#182533',
  listo: '#7ce17b',
  listoBg: '#182c1b',
  entregado: '#c9c2b5',
  entregadoBg: '#262319',
};

// Retrocompatibilidad 100%: las pantallas que importan `colors` estáticamente siguen funcionando.
export const colors: ThemeColors = lightColors;

export const typography = {
  displayLg: {
    fontFamily: 'Poppins_700Bold',
    fontSize: 32,
    lineHeight: 40,
    letterSpacing: -0.64,
  },
  displayLgMobile: {
    fontFamily: 'Poppins_700Bold',
    fontSize: 28,
    lineHeight: 36,
    letterSpacing: -0.56,
  },
  headlineMd: {
    fontFamily: 'Poppins_600SemiBold',
    fontSize: 24,
    lineHeight: 32,
  },
  titleSm: {
    fontFamily: 'Poppins_600SemiBold',
    fontSize: 18,
    lineHeight: 24,
  },
  bodyMd: {
    fontFamily: 'Inter_400Regular',
    fontSize: 16,
    lineHeight: 24,
  },
  bodySm: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    lineHeight: 20,
  },
  labelBold: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
    lineHeight: 20,
  },
  buttonText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 16,
    lineHeight: 18,
    letterSpacing: 0.16,
  },
  valueDisplay: {
    fontFamily: 'Poppins_700Bold',
    fontSize: 20,
    lineHeight: 24,
    fontVariant: ['tabular-nums'] as ('tabular-nums')[],
  },
  productTitle: {
    fontFamily: 'Poppins_600SemiBold',
    fontSize: 16,
    lineHeight: 24,
  },
  labelCaption: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.24,
  },
  metadata: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12,
    lineHeight: 16,
  },
};

export const spacing = {
  xs: 4,
  base: 8,
  sm: 12,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
  containerMax: 440,
  gutter: 16,
} as const;

export const borderRadius = {
  sm: 4,
  md: 8,
  lg: 12,
  xl: 16,
  full: 9999,
} as const;

export const tabularNums = {
  fontVariant: ['tabular-nums'] as ('tabular-nums')[],
};

export const shadows = {
  sm: {
    shadowColor: '#261a00',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  md: {
    shadowColor: '#261a00',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  lg: {
    shadowColor: '#261a00',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 24,
    elevation: 8,
  },
} as const;
