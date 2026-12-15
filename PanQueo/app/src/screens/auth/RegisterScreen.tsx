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
import { MaterialIcons } from '@expo/vector-icons';
import { ScreenWrapper } from '../../components/navigation/ScreenWrapper';
import { Button, Input, ErrorMessage } from '../../components/ui';
import { useForm } from '../../lib/hooks/useForm';
import { fonts, typography, spacing, borderRadius, shadows } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';
import { required, minLength } from '../../lib/utils/validators';
import apiClient from '../../lib/api/client';

type ThemeColors = ReturnType<typeof useTheme>['colors'];

interface RegisterResult {
  message: string;
}

export interface RegisterScreenProps {
  navigation?: any;
}

export const RegisterScreen = ({ navigation }: RegisterScreenProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const { values, errors, touched, handleChange, handleBlur, validateAll } = useForm(
    { nombre: '', apellido: '', email: '', telefono: '', password: '', confirmPassword: '' },
    {
      nombre: [required],
      apellido: [required],
      email: [required],
      telefono: [required],
      password: [required, minLength(12)],
      confirmPassword: [required],
    },
  );
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [result, setResult] = useState<RegisterResult | null>(null);

  const handleRegister = async () => {
    if (!validateAll()) return;
    if (values.password !== values.confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const response = await apiClient.post('/api/auth/register', {
        nombre: values.nombre.trim(),
        apellido: values.apellido.trim(),
        email: values.email.trim(),
        telefono: values.telefono.trim(),
        password: values.password,
      });
      setResult({
        message: response.data?.message || 'Revisa tu correo para verificar la cuenta.',
      });
    } catch (err: any) {
      setError(err?.message || 'Error al registrarse');
    } finally {
      setLoading(false);
    }
  };

  if (result) {
    return (
      <ScreenWrapper>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={styles.successIconCircle}>
                <MaterialIcons name="mark-email-read" size={32} color={colors.metricText4} />
              </View>
              <Text style={styles.title}>Revisa tu correo</Text>
              <Text style={styles.subtitle}>{result.message}</Text>
            </View>

            <Button
              title="Ir a iniciar sesión"
              onPress={() => navigation?.navigate('Login')}
              style={styles.button}
            />
          </View>
        </ScrollView>
      </ScreenWrapper>
    );
  }

  return (
    <ScreenWrapper>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <View style={styles.logosRow}>
                <View style={styles.logoIconBox}>
                  <Image source={require('../../../assets/icon.png')} style={styles.logoIcon} />
                </View>
                <Image source={require('../../../assets/sparkle.png')} style={styles.sparkleAvatar} />
              </View>
              <Text style={styles.title}>Crear Cuenta</Text>
              <Text style={styles.subtitle}>Regístrate para gestionar tu negocio en PanQueo</Text>
            </View>
            <ErrorMessage message={error} />
            <View style={styles.form}>
              <Input
                label="Nombre"
                value={values.nombre}
                onChangeText={(v: string) => handleChange('nombre', v)}
                onBlur={() => handleBlur('nombre')}
                placeholder="Tu nombre"
                error={touched.nombre ? errors.nombre : undefined}
                autoComplete="name-given"
                textContentType="givenName"
                autoCapitalize="words"
              />
              <Input
                label="Apellido"
                value={values.apellido}
                onChangeText={(v: string) => handleChange('apellido', v)}
                onBlur={() => handleBlur('apellido')}
                placeholder="Tu apellido"
                error={touched.apellido ? errors.apellido : undefined}
                autoComplete="name-family"
                textContentType="familyName"
                autoCapitalize="words"
              />
              <Input
                label="Correo electrónico"
                value={values.email}
                onChangeText={(v: string) => handleChange('email', v)}
                onBlur={() => handleBlur('email')}
                placeholder="tucorreo@ejemplo.com"
                error={touched.email ? errors.email : undefined}
                keyboardType="email-address"
                autoComplete="email"
                textContentType="emailAddress"
              />
              <Input
                label="Teléfono"
                value={values.telefono}
                onChangeText={(v: string) => handleChange('telefono', v)}
                onBlur={() => handleBlur('telefono')}
                placeholder="+58 412 123 4567"
                error={touched.telefono ? errors.telefono : undefined}
                keyboardType="phone-pad"
                autoComplete="tel"
                textContentType="telephoneNumber"
              />
              <Input
                label="Contraseña"
                value={values.password}
                onChangeText={(v: string) => handleChange('password', v)}
                onBlur={() => handleBlur('password')}
                placeholder="Contraseña (mín. 12 caracteres)"
                error={touched.password ? errors.password : undefined}
                secureTextEntry
                autoComplete="new-password"
                textContentType="newPassword"
              />
              <Input
                label="Confirmar contraseña"
                value={values.confirmPassword}
                onChangeText={(v: string) => handleChange('confirmPassword', v)}
                onBlur={() => handleBlur('confirmPassword')}
                placeholder="Repite la contraseña"
                error={touched.confirmPassword ? errors.confirmPassword : undefined}
                secureTextEntry
                autoComplete="new-password"
                textContentType="newPassword"
              />
              <Text style={styles.hint}>
                Usa al menos 12 caracteres. Mejor una frase larga y fácil de recordar. No se
                permiten contraseñas comunes ni filtradas.
              </Text>
              <Button
                title="Registrarse"
                onPress={handleRegister}
                loading={loading}
                style={styles.button}
              />
            </View>
            <TouchableOpacity
              onPress={() => navigation?.navigate('Login')}
              style={styles.linkTouch}
              accessibilityRole="button"
            >
              <Text style={styles.footerText}>
                ¿Ya tienes cuenta? <Text style={styles.footerLink}>Inicia sesión</Text>
              </Text>
            </TouchableOpacity>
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
    cardHeader: {
      alignItems: 'center',
      gap: spacing.base,
    },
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
    successIconCircle: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: colors.metricBg4,
      borderWidth: 1,
      borderColor: colors.metricBorder4,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: { ...typography.headlineMd, color: colors.primary, textAlign: 'center' },
    subtitle: { ...typography.bodySm, color: colors.onSurfaceVariant, textAlign: 'center' },
    form: { gap: spacing.xs },
    hint: { ...typography.metadata, color: colors.onSurfaceVariant, lineHeight: 17 },
    button: { marginTop: spacing.xs },
    linkTouch: {
      minHeight: 44,
      justifyContent: 'center',
      alignItems: 'center',
    },
    footerText: { ...typography.bodySm, color: colors.onSurfaceVariant, textAlign: 'center' },
    footerLink: { color: colors.primary, fontFamily: fonts.interSemiBold },
  });
