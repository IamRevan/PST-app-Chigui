import { useState, useMemo } from 'react';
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
import {
  solicitarRecuperacionSchema,
  restablecerPasswordSchema,
  type SolicitarRecuperacionInput,
  type RestablecerPasswordInput,
} from '@panqueo/shared';
import { CheckCircle2, MailCheck } from 'lucide-react-native';
import { ScreenWrapper } from '../../components/navigation/ScreenWrapper';
import { Button, Input, ErrorMessage, Icon, FormInput } from '../../components/ui';
import { fonts, typography, spacing, borderRadius, shadows } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';
import apiClient from '../../lib/api/client';

type ThemeColors = ReturnType<typeof useTheme>['colors'];
type ResetStep = 'request' | 'sent' | 'reset' | 'done';

export interface ResetPasswordScreenProps {
  navigation?: any;
}

export const ResetPasswordScreen = ({ navigation }: ResetPasswordScreenProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [step, setStep] = useState<ResetStep>('request');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const requestForm = useForm<SolicitarRecuperacionInput>({
    resolver: zodResolver(solicitarRecuperacionSchema),
    defaultValues: { email: '' },
  });

  const resetForm = useForm<RestablecerPasswordInput>({
    resolver: zodResolver(restablecerPasswordSchema),
    defaultValues: { token: '', password: '' },
  });

  const solicitar = async (values: SolicitarRecuperacionInput) => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiClient.post('/api/auth/solicitar-recuperacion', {
        email: values.email.trim(),
      });
      setMessage(
        response.data?.message ||
          'Si el correo está registrado, recibirás las instrucciones para restablecer tu contraseña.',
      );
      setStep('sent');
    } catch (err: any) {
      setError(err?.message || 'Error al enviar la solicitud');
    } finally {
      setLoading(false);
    }
  };

  const restablecer = async (values: RestablecerPasswordInput) => {
    if (values.password !== confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const response = await apiClient.post('/api/auth/restablecer-password', {
        token: values.token.trim(),
        password: values.password,
      });
      setMessage(response.data?.message || 'Contraseña actualizada. Inicia sesión.');
      setStep('done');
    } catch (err: any) {
      setError(err?.message || 'No se pudo restablecer la contraseña');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScreenWrapper>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            {step === 'done' ? (
              <View style={styles.successContainer}>
                <View style={styles.successCircle}>
                  <Icon icon={CheckCircle2} size={40} color={colors.metricText4} />
                </View>
                <Text style={styles.title}>Contraseña actualizada</Text>
                <Text style={styles.message}>{message}</Text>
                <Button
                  title="Volver al inicio"
                  onPress={() => navigation?.navigate('Login')}
                  style={styles.button}
                />
              </View>
            ) : step === 'reset' ? (
              <>
                <View style={styles.cardHeader}>
                  <Text style={styles.title}>Nueva contraseña</Text>
                  <Text style={styles.message}>
                    Pega el token de recuperación y elige una contraseña nueva (mínimo 12 caracteres).
                  </Text>
                </View>
                <ErrorMessage message={error} />
                <FormInput
                  control={resetForm.control}
                  name="token"
                  label="Token de recuperación"
                  placeholder="Token de recuperación"
                  autoComplete="one-time-code"
                  autoCorrect={false}
                />
                <FormInput
                  control={resetForm.control}
                  name="password"
                  label="Nueva contraseña"
                  placeholder="Nueva contraseña (mín. 12)"
                  secureTextEntry
                  autoComplete="new-password"
                  textContentType="newPassword"
                />
                <Input
                  label="Confirmar contraseña"
                  value={confirmPassword}
                  onChangeText={setConfirmPassword}
                  placeholder="Repite la contraseña"
                  secureTextEntry
                  autoComplete="new-password"
                  textContentType="newPassword"
                  onSubmitEditing={resetForm.handleSubmit(restablecer)}
                />
                <Button
                  title="Guardar contraseña"
                  onPress={resetForm.handleSubmit(restablecer)}
                  loading={loading || resetForm.formState.isSubmitting}
                />
                <TouchableOpacity
                  onPress={() => navigation?.navigate('Login')}
                  style={styles.linkTouch}
                  accessibilityRole="button"
                >
                  <Text style={styles.backLink}>Volver al inicio de sesión</Text>
                </TouchableOpacity>
              </>
            ) : step === 'sent' ? (
              <View style={styles.successContainer}>
                <View style={styles.successCircle}>
                  <Icon icon={MailCheck} size={40} color={colors.metricText4} />
                </View>
                <Text style={styles.title}>Revisa tu correo</Text>
                <Text style={styles.message}>{message}</Text>

                <Button
                  title="Ya tengo un token"
                  onPress={() => {
                    setError(null);
                    setStep('reset');
                  }}
                  style={styles.button}
                />
                <TouchableOpacity
                  onPress={() => navigation?.navigate('Login')}
                  style={styles.linkTouch}
                  accessibilityRole="button"
                >
                  <Text style={styles.backLink}>Volver al inicio de sesión</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                <View style={styles.cardHeader}>
                  <View style={styles.logosRow}>
                    <View style={styles.logoIconBox}>
                      <Image source={require('../../../assets/icon.png')} style={styles.logoIcon} />
                    </View>
                    <Image source={require('../../../assets/sparkle.png')} style={styles.sparkleAvatar} />
                  </View>
                  <Text style={styles.title}>Restablecer Contraseña</Text>
                  <Text style={styles.message}>
                    Ingresa tu correo y te enviaremos las instrucciones.
                  </Text>
                </View>
                <ErrorMessage message={error} />
                <FormInput
                  control={requestForm.control}
                  name="email"
                  label="Correo electrónico"
                  placeholder="tucorreo@ejemplo.com"
                  keyboardType="email-address"
                  autoComplete="email"
                  textContentType="emailAddress"
                  onSubmitEditing={requestForm.handleSubmit(solicitar)}
                />
                <Button
                  title="Enviar enlace"
                  onPress={requestForm.handleSubmit(solicitar)}
                  loading={loading || requestForm.formState.isSubmitting}
                  style={styles.button}
                />
                <TouchableOpacity
                  onPress={() => navigation?.navigate('Login')}
                  style={styles.linkTouch}
                  accessibilityRole="button"
                >
                  <Text style={styles.backLink}>Volver al inicio de sesión</Text>
                </TouchableOpacity>
              </>
            )}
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
    cardHeader: { alignItems: 'center', gap: spacing.base },
    logosRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    logoIconBox: {
      width: 48,
      height: 48,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.metricBg1,
      borderWidth: 1,
      borderColor: colors.metricBorder1,
      padding: 4,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
    logoIcon: { width: '100%', height: '100%', resizeMode: 'contain' },
    sparkleAvatar: {
      width: 44,
      height: 44,
      borderRadius: 22,
      borderWidth: 2,
      borderColor: colors.primaryContainer,
      resizeMode: 'cover',
    },
    successContainer: { alignItems: 'center', gap: spacing.md },
    successCircle: {
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: colors.metricBg4,
      borderWidth: 1,
      borderColor: colors.metricBorder4,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: { ...typography.headlineMd, color: colors.primary, textAlign: 'center' },
    message: { ...typography.bodySm, color: colors.onSurfaceVariant, textAlign: 'center' },
    button: { marginTop: spacing.xs, width: '100%' },
    linkTouch: {
      minHeight: 44,
      justifyContent: 'center',
      alignItems: 'center',
    },
    backLink: {
      ...typography.bodySm,
      color: colors.primary,
      textAlign: 'center',
      fontFamily: fonts.interSemiBold,
    },
  });
