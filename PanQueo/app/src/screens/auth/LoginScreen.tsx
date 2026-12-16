import { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TouchableOpacity,
  Image,
} from 'react-native';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type LoginInput } from '@panqueo/shared';
import { Check, ShieldCheck } from 'lucide-react-native';
import { ScreenWrapper } from '../../components/navigation/ScreenWrapper';
import { Button, Input, ErrorMessage, Icon, FormInput } from '../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { fonts, typography, spacing, borderRadius, shadows, tabularNums } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';
import { getItem, setItem, removeItem } from '../../lib/utils/storage';
import apiClient from '../../lib/api/client';

const REMEMBER_EMAIL_KEY = 'pq_remember_email';

type ThemeColors = ReturnType<typeof useTheme>['colors'];

export interface LoginScreenProps {
  navigation?: any;
}

export const LoginScreen = ({ navigation }: LoginScreenProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const { login } = useAuth();
  const {
    control,
    handleSubmit,
    getValues,
    setValue,
    formState: { isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });
  const [rememberMe, setRememberMe] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [mfaToken, setMfaToken] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState<string>('');
  const [needsVerification, setNeedsVerification] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const saved = await getItem<string>(REMEMBER_EMAIL_KEY);
      if (active && saved) {
        setValue('email', saved);
        setRememberMe(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [setValue]);

  const completeLogin = async (response: any) => {
    const token = response.data?.data?.token || response.data?.token;
    const user = response.data?.data?.user || response.data?.user;
    if (!token || !user) {
      throw new Error('Respuesta de autenticación no válida.');
    }
    await login(token, user);
  };

  const verifyMfa = async () => {
    const code = mfaCode.trim();
    if (!code) {
      setError('Ingresa el código de verificación.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const response = await apiClient.post('/api/auth/mfa/verificar', {
        mfa_token: mfaToken,
        code,
      });
      await completeLogin(response);
    } catch (err: any) {
      const codeErr = err?.data?.code;
      if (codeErr === 'MFA_TOKEN_INVALIDO') {
        setMfaToken(null);
        setMfaCode('');
        setInfo(null);
        setError('La verificación expiró. Inicia sesión de nuevo.');
      } else if (codeErr === 'MFA_INVALIDO') {
        setError('Código inválido. Revisa la hora de tu dispositivo o usa un código de recuperación.');
      } else {
        setError(err?.message || 'No se pudo verificar el código.');
      }
    } finally {
      setLoading(false);
    }
  };

  const onSubmitLogin = async (values: LoginInput) => {
    setLoading(true);
    setError(null);
    setInfo(null);
    setNeedsVerification(false);
    try {
      if (rememberMe) {
        await setItem(REMEMBER_EMAIL_KEY, values.email.trim().toLowerCase());
      } else {
        await removeItem(REMEMBER_EMAIL_KEY);
      }
      const response = await apiClient.post('/api/auth/login', values);

      if (response.data?.status === 'mfa_required' || response.data?.code === 'MFA_REQUERIDO') {
        setMfaToken(response.data?.data?.mfa_token || null);
        setMfaCode('');
        setInfo('Ingresa el código de 6 dígitos de tu aplicación autenticadora o un código de recuperación.');
        return;
      }

      await completeLogin(response);
    } catch (err: any) {
      const code = err?.data?.code;
      if (code === 'EMAIL_NO_VERIFICADO') {
        setNeedsVerification(true);
        setError('Debes verificar tu correo antes de iniciar sesión. Revisa tu bandeja de entrada.');
      } else if (code === 'CUENTA_BLOQUEADA') {
        setError(err?.message || 'Demasiados intentos fallidos. Intenta más tarde.');
      } else if (code === 'CREDENCIALES_INVALIDAS') {
        setError('Correo o contraseña incorrectos.');
      } else {
        setError(err?.message || 'Error al iniciar sesión');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = () => {
    if (mfaToken) {
      void verifyMfa();
      return;
    }
    void handleSubmit(onSubmitLogin)();
  };

  const resendVerification = async () => {
    const currentEmail = getValues('email').trim();
    if (!currentEmail) {
      setError('Escribe tu correo para reenviar la verificación.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const response = await apiClient.post('/api/auth/reenviar-verificacion', {
        email: currentEmail,
      });
      setInfo(
        response.data?.message ||
          'Si el correo está pendiente, enviamos un nuevo enlace de verificación.',
      );
    } catch (err: any) {
      setError(err?.message || 'No se pudo reenviar la verificación.');
    } finally {
      setLoading(false);
    }
  };

  const volverAlLogin = () => {
    setMfaToken(null);
    setMfaCode('');
    setInfo(null);
    setError(null);
  };

  return (
    <ScreenWrapper>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <View style={styles.brandHeader}>
              <View style={styles.logosRow}>
                <View style={styles.logoIconBox}>
                  <Image source={require('../../../assets/icon.png')} style={styles.logoIcon} />
                </View>
                <Image source={require('../../../assets/sparkle.png')} style={styles.sparkleAvatar} />
              </View>
              <Text style={styles.appName}>PanQueo</Text>
              <Text style={styles.subtitle}>
                {mfaToken
                  ? 'Verificación en dos pasos'
                  : 'Inicia sesión para gestionar pedidos, inventario FEFO y finanzas'}
              </Text>
            </View>

            <ErrorMessage message={error} />

            {info ? (
              <View style={styles.infoBox}>
                <Icon icon={ShieldCheck} size={18} color={colors.metricText1} />
                <Text style={styles.infoText}>{info}</Text>
              </View>
            ) : null}

            {needsVerification ? (
              <TouchableOpacity
                onPress={resendVerification}
                style={styles.linkTouch}
                accessibilityRole="button"
              >
                <Text style={styles.centerLink}>Reenviar correo de verificación</Text>
              </TouchableOpacity>
            ) : null}

            {mfaToken ? (
              <View style={styles.form}>
                <Input
                  label="Código TOTP o recuperación"
                  value={mfaCode}
                  onChangeText={setMfaCode}
                  placeholder="123456 o XXXXX-XXXXX"
                  keyboardType="default"
                  autoCapitalize="characters"
                  maxLength={11}
                  autoComplete="one-time-code"
                  textContentType="oneTimeCode"
                  returnKeyType="done"
                  onSubmitEditing={handleLogin}
                  style={styles.mfaInput}
                />
                <Button
                  title="Verificar código"
                  onPress={handleLogin}
                  loading={loading}
                  style={styles.button}
                />
                <TouchableOpacity
                  onPress={volverAlLogin}
                  style={styles.linkTouch}
                  accessibilityRole="button"
                >
                  <Text style={styles.centerLink}>Volver al inicio de sesión</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.form}>
                <FormInput
                  control={control}
                  name="email"
                  label="Correo electrónico"
                  placeholder="admin@panqueo.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoComplete="email"
                  textContentType="username"
                  returnKeyType="next"
                />
                <FormInput
                  control={control}
                  name="password"
                  label="Contraseña"
                  placeholder="••••••••"
                  secureTextEntry
                  autoComplete="current-password"
                  textContentType="password"
                  returnKeyType="go"
                  onSubmitEditing={handleLogin}
                />
                <View style={styles.utilities}>
                  <TouchableOpacity
                    onPress={() => setRememberMe((v) => !v)}
                    style={styles.rememberTouch}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: rememberMe }}
                  >
                    <View
                      style={[
                        styles.checkbox,
                        rememberMe && styles.checkboxChecked,
                      ]}
                    >
                      {rememberMe ? (
                        <Icon icon={Check} size={12} color={colors.onPrimaryContainer} strokeWidth={2.8} />
                      ) : null}
                    </View>
                    <Text style={styles.rememberText}>Recuérdame</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => navigation?.navigate('ResetPassword')}
                    style={styles.linkTouch}
                    accessibilityRole="button"
                  >
                    <Text style={styles.forgotLink}>¿Olvidaste tu contraseña?</Text>
                  </TouchableOpacity>
                </View>
                <Button
                  title="Iniciar sesión"
                  onPress={handleLogin}
                  loading={loading || isSubmitting}
                  disabled={loading || isSubmitting}
                  style={styles.button}
                />
              </View>
            )}

            <TouchableOpacity
              onPress={() => navigation?.navigate('Register')}
              style={styles.linkTouch}
              accessibilityRole="button"
            >
              <Text style={styles.footerText}>
                ¿No tienes una cuenta? <Text style={styles.footerLink}>Regístrate aquí</Text>
              </Text>
            </TouchableOpacity>

            <Text style={styles.legalCaption}>
              Inversiones Dulsal Johanel C.A. · Sistema Operativo PanQueo
            </Text>
          </View>

          <View style={styles.securityBadge}>
            <Icon icon={ShieldCheck} size={16} color={colors.metricText1} />
            <Text style={styles.securityText}>Sesión protegida</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenWrapper>
  );
};

const createStyles = (colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.surface },
    scroll: {
      flexGrow: 1,
      justifyContent: 'center',
      paddingHorizontal: spacing.gutter,
      paddingVertical: spacing.xl,
    },
    card: {
      width: '100%',
      maxWidth: spacing.containerMax,
      alignSelf: 'center',
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      padding: spacing.lg,
      ...shadows.md,
      gap: spacing.md,
    },
    brandHeader: {
      alignItems: 'center',
      gap: spacing.base,
    },
    logosRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    logoIconBox: {
      width: 56,
      height: 56,
      borderRadius: borderRadius.xl,
      backgroundColor: colors.metricBg1,
      borderWidth: 1,
      borderColor: colors.metricBorder1,
      padding: 6,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    logoIcon: { width: '100%', height: '100%', resizeMode: 'contain' },
    sparkleAvatar: {
      width: 48,
      height: 48,
      borderRadius: 24,
      borderWidth: 2,
      borderColor: colors.primaryContainer,
      resizeMode: 'cover',
    },
    appName: {
      ...typography.displayLgMobile,
      fontSize: 26,
      color: colors.primary,
      marginTop: 2,
    },
    subtitle: {
      ...typography.bodySm,
      color: colors.onSurfaceVariant,
      textAlign: 'center',
    },
    infoBox: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.base,
      backgroundColor: colors.metricBg1,
      borderWidth: 1,
      borderColor: colors.metricBorder1,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderRadius: borderRadius.lg,
    },
    infoText: {
      ...typography.bodySm,
      color: colors.onSurface,
      flex: 1,
      fontSize: 12,
    },
    form: { gap: spacing.xs },
    mfaInput: { ...tabularNums } as any,
    linkTouch: {
      minHeight: 44,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: spacing.xs,
    },
    utilities: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.xs,
    },
    rememberTouch: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingRight: spacing.xs,
    },
    checkbox: {
      width: 18,
      height: 18,
      borderRadius: 5,
      borderWidth: 1.5,
      borderColor: colors.outlineVariant,
      backgroundColor: colors.surfaceContainerLow,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkboxChecked: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryContainer,
    },
    rememberText: {
      ...typography.bodySm,
      color: colors.onSurfaceVariant,
    },
    forgotLink: {
      ...typography.bodySm,
      color: colors.primary,
      fontFamily: fonts.interSemiBold,
    },
    centerLink: {
      ...typography.bodySm,
      color: colors.primary,
      fontFamily: fonts.interSemiBold,
      textAlign: 'center',
    },
    button: { marginTop: spacing.xs },
    footerText: {
      ...typography.bodySm,
      color: colors.onSurfaceVariant,
      textAlign: 'center',
    },
    footerLink: {
      color: colors.primary,
      fontFamily: fonts.interSemiBold,
    },
    legalCaption: {
      ...typography.metadata,
      color: colors.onSurfaceVariant,
      textAlign: 'center',
      fontSize: 11,
    },
    securityBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'center',
      marginTop: spacing.lg,
      gap: spacing.base,
      backgroundColor: colors.metricBg1,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
      borderRadius: borderRadius.full,
      borderWidth: 1,
      borderColor: colors.metricBorder1,
    },
    securityText: {
      ...typography.labelBold,
      color: colors.metricText1,
      fontSize: 12,
    },
  });
