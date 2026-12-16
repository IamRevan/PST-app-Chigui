import { useCallback, useState, useMemo } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Lock, ArrowLeft, AlertCircle, CheckCircle2, Ban } from 'lucide-react-native';
import { ScreenWrapper } from '../../components/navigation/ScreenWrapper';
import { Card, Icon } from '../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import apiClient from '../../lib/api/client';
import { ENDPOINTS } from '../../lib/api/endpoints';
import { fonts, typography, spacing, borderRadius } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';

type ThemeColors = ReturnType<typeof useTheme>['colors'];
type RolUsuario = 'admin' | 'desarrollador' | 'cocinero' | 'vendedor';

interface AvisoUsuarios {
  tipo: 'ok' | 'error';
  texto: string;
}

export interface UsuarioAdminItem {
  id: number;
  nombre: string;
  apellido?: string | null;
  email: string;
  rol: RolUsuario | string;
  activo: boolean;
  email_verificado?: boolean;
  mfa_habilitado?: boolean;
}

export interface UsuariosScreenProps {
  navigation: any;
}

const ROLES: RolUsuario[] = ['admin', 'desarrollador', 'cocinero', 'vendedor'];

const ETIQUETAS_ROL: Record<RolUsuario, string> = {
  admin: 'Administrador',
  desarrollador: 'Desarrollador',
  cocinero: 'Cocinero',
  vendedor: 'Vendedor',
};

const confirmar = ({
  titulo,
  mensaje,
  textoConfirmar = 'Confirmar',
}: {
  titulo: string;
  mensaje: string;
  textoConfirmar?: string;
}): Promise<boolean> =>
  new Promise((resolve) => {
    if (Platform.OS === 'web') {
      const win = (globalThis as any).window;
      const aceptado = win?.confirm ? Boolean(win.confirm(`${titulo}\n\n${mensaje}`)) : true;
      resolve(aceptado);
      return;
    }

    Alert.alert(
      titulo,
      mensaje,
      [
        { text: 'Cancelar', style: 'cancel', onPress: () => resolve(false) },
        { text: textoConfirmar, style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });

export const UsuariosScreen = ({ navigation }: UsuariosScreenProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const { user } = useAuth();
  const [cargando, setCargando] = useState<boolean>(true);
  const [refrescando, setRefrescando] = useState<boolean>(false);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [usuarios, setUsuarios] = useState<UsuarioAdminItem[]>([]);
  const [aviso, setAviso] = useState<AvisoUsuarios | null>(null);

  const esGestor = Boolean(
    user && (user.rol === 'admin' || user.rol === 'desarrollador'),
  );

  const avisar = (tipo: 'ok' | 'error', texto: string) => setAviso({ tipo, texto });

  const cargarUsuarios = useCallback(async () => {
    const res = await apiClient.get(ENDPOINTS.ADMIN_USUARIOS);
    setUsuarios(res.data?.data || []);
  }, []);

  const refrescar = useCallback(async () => {
    setRefrescando(true);
    try {
      await cargarUsuarios();
      setAviso(null);
    } catch (error: any) {
      avisar('error', error?.message || 'No se pudo cargar la lista de usuarios.');
    } finally {
      setRefrescando(false);
      setCargando(false);
    }
  }, [cargarUsuarios]);

  useFocusEffect(
    useCallback(() => {
      if (!esGestor) return undefined;

      cargarUsuarios()
        .then(() => setCargando(false))
        .catch((error: any) => {
          setCargando(false);
          avisar('error', error?.message || 'No tienes permisos para ver los usuarios.');
        });

      return () => {};
    }, [esGestor, cargarUsuarios]),
  );

  const cambiarRol = async (objetivo: UsuarioAdminItem, rol: RolUsuario) => {
    if (rol === objetivo.rol) return;
    setOcupado(`rol-${objetivo.id}`);
    setAviso(null);
    try {
      await apiClient.patch(ENDPOINTS.ADMIN_USUARIO_ROL(objetivo.id), { rol });
      avisar('ok', `Rol de ${objetivo.nombre} actualizado a ${ETIQUETAS_ROL[rol]}.`);
      await cargarUsuarios();
    } catch (error: any) {
      avisar('error', error?.message || 'No se pudo cambiar el rol.');
    } finally {
      setOcupado(null);
    }
  };

  const cambiarEstado = async (objetivo: UsuarioAdminItem, activo: boolean) => {
    const aceptado = await confirmar({
      titulo: activo ? 'Activar cuenta' : 'Desactivar cuenta',
      mensaje: activo
        ? `¿Permitir que ${objetivo.nombre} ${objetivo.apellido || ''} vuelva a iniciar sesión?`
        : `¿Impedir que ${objetivo.nombre} ${objetivo.apellido || ''} inicie sesión? Podrás reactivarla cuando quieras.`,
      textoConfirmar: activo ? 'Activar' : 'Desactivar',
    });
    if (!aceptado) return;

    setOcupado(`estado-${objetivo.id}`);
    setAviso(null);
    try {
      await apiClient.patch(ENDPOINTS.ADMIN_USUARIO_ESTADO(objetivo.id), { activo });
      avisar('ok', activo ? 'Cuenta activada.' : 'Cuenta desactivada.');
      await cargarUsuarios();
    } catch (error: any) {
      avisar('error', error?.message || 'No se pudo actualizar el estado.');
    } finally {
      setOcupado(null);
    }
  };

  if (!esGestor) {
    return (
      <ScreenWrapper>
        <View style={styles.centered}>
          <Icon icon={Lock} size={40} color={colors.outline} />
          <Text style={styles.sinAcceso}>
            Solo administradores y desarrolladores pueden gestionar usuarios.
          </Text>
        </View>
      </ScreenWrapper>
    );
  }

  return (
    <ScreenWrapper>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refrescando}
            onRefresh={refrescar}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
      >
        <View style={styles.headerRow}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Volver"
          >
            <Icon icon={ArrowLeft} size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <View style={styles.headerTextWrap}>
            <Text style={styles.title}>Usuarios y roles</Text>
            <Text style={styles.subtitle}>
              Asigna roles y activa o desactiva cuentas de inmediato
            </Text>
          </View>
        </View>

        {aviso && (
          <View style={[styles.aviso, aviso.tipo === 'error' ? styles.avisoError : styles.avisoOk]}>
            <Icon
              icon={aviso.tipo === 'error' ? AlertCircle : CheckCircle2}
              size={18}
              color={aviso.tipo === 'error' ? colors.metricText2 : colors.metricText4}
            />
            <Text
              style={[
                styles.avisoText,
                { color: aviso.tipo === 'error' ? colors.onErrorContainer : colors.metricText4 },
              ]}
            >
              {aviso.texto}
            </Text>
          </View>
        )}

        {cargando ? (
          <View style={styles.centered}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : (
          usuarios.map((usuario) => {
            const esYo = Boolean(user && user.id === usuario.id);
            const ocupandoEstado = ocupado === `estado-${usuario.id}`;
            return (
              <Card key={usuario.id} style={[styles.userCard, !usuario.activo && styles.userCardInactivo]}>
                <View style={styles.userHeader}>
                  <View style={styles.userInfo}>
                    <Text style={styles.userName}>
                      {usuario.nombre} {usuario.apellido}
                      {esYo ? ' (tú)' : ''}
                    </Text>
                    <Text style={styles.userEmail}>{usuario.email}</Text>
                    <View style={styles.badges}>
                      <View
                        style={[
                          styles.badge,
                          usuario.email_verificado ? styles.badgeOk : styles.badgeWarn,
                        ]}
                      >
                        <Text
                          style={[
                            styles.badgeText,
                            { color: usuario.email_verificado ? colors.metricText4 : colors.metricText1 },
                          ]}
                        >
                          {usuario.email_verificado ? 'Verificado' : 'Sin verificar'}
                        </Text>
                      </View>
                      {usuario.mfa_habilitado && (
                        <View style={[styles.badge, styles.badgeInfo]}>
                          <Text style={[styles.badgeText, { color: colors.metricText3 }]}>MFA</Text>
                        </View>
                      )}
                      {!usuario.activo && (
                        <View style={[styles.badge, styles.badgeErr]}>
                          <Text style={[styles.badgeText, { color: colors.metricText2 }]}>Desactivado</Text>
                        </View>
                      )}
                    </View>
                  </View>
                </View>

                <Text style={styles.rolLabel}>Rol</Text>
                <View style={styles.pillsRow}>
                  {ROLES.map((rol) => {
                    const activo = usuario.rol === rol;
                    const ocupandoRol = ocupado === `rol-${usuario.id}`;
                    return (
                      <TouchableOpacity
                        key={rol}
                        disabled={esYo || Boolean(ocupado)}
                        onPress={() => cambiarRol(usuario, rol)}
                        style={[styles.pill, activo && styles.pillActiva, esYo && styles.pillDeshabilitada]}
                        activeOpacity={0.7}
                      >
                        {ocupandoRol && activo && (
                          <ActivityIndicator size="small" color={colors.onPrimaryContainer} style={styles.pillSpinner} />
                        )}
                        <Text style={[styles.pillText, activo && styles.pillTextActiva]}>
                          {ETIQUETAS_ROL[rol]}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <TouchableOpacity
                  disabled={esYo || Boolean(ocupado)}
                  onPress={() => cambiarEstado(usuario, !usuario.activo)}
                  style={[
                    styles.estadoBtn,
                    usuario.activo ? styles.estadoBtnDesactivar : styles.estadoBtnActivar,
                    esYo && styles.pillDeshabilitada,
                  ]}
                  activeOpacity={0.75}
                >
                  {ocupandoEstado ? (
                    <ActivityIndicator
                      size="small"
                      color={usuario.activo ? colors.error : colors.onPrimaryContainer}
                    />
                  ) : (
                    <Icon
                      icon={usuario.activo ? Ban : CheckCircle2}
                      size={18}
                      color={usuario.activo ? colors.error : colors.onPrimaryContainer}
                    />
                  )}
                  <Text
                    style={[
                      styles.estadoBtnText,
                      { color: usuario.activo ? colors.error : colors.onPrimaryContainer },
                    ]}
                  >
                    {usuario.activo ? 'Desactivar cuenta' : 'Activar cuenta'}
                  </Text>
                </TouchableOpacity>
              </Card>
            );
          })
        )}
      </ScrollView>
    </ScreenWrapper>
  );
};

const createStyles = (colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.surface },
    content: { padding: spacing.gutter, paddingBottom: 100, gap: spacing.sm },
    headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    headerTextWrap: { flex: 1 },
    backBtn: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerLow,
      justifyContent: 'center',
      alignItems: 'center',
    },
    title: { ...typography.headlineMd, fontSize: 20, color: colors.onSurface },
    subtitle: { ...typography.bodySm, color: colors.onSurfaceVariant, fontSize: 12 },
    centered: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40, gap: 12 },
    sinAcceso: { ...typography.bodySm, color: colors.onSurfaceVariant, textAlign: 'center', paddingHorizontal: spacing.lg },
    aviso: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.base,
      padding: spacing.sm,
      borderRadius: borderRadius.lg,
      borderWidth: 1,
    },
    avisoOk: { backgroundColor: colors.metricBg4, borderColor: colors.metricBorder4 },
    avisoError: { backgroundColor: colors.errorContainer, borderColor: colors.metricBorder2 },
    avisoText: { ...typography.bodySm, flex: 1, fontSize: 13 },
    userCard: { padding: spacing.md, gap: spacing.sm, borderRadius: borderRadius.xl },
    userCardInactivo: { opacity: 0.75 },
    userHeader: { flexDirection: 'row', justifyContent: 'space-between' },
    userInfo: { flex: 1, gap: 2 },
    userName: { ...typography.labelBold, color: colors.onSurface, fontSize: 15 },
    userEmail: { ...typography.bodySm, color: colors.onSurfaceVariant, fontSize: 12 },
    badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.base, marginTop: 6 },
    badge: {
      paddingHorizontal: 10,
      paddingVertical: 3,
      borderRadius: borderRadius.full,
    },
    badgeOk: { backgroundColor: colors.metricBg4 },
    badgeWarn: { backgroundColor: colors.metricBg1 },
    badgeInfo: { backgroundColor: colors.metricBg3 },
    badgeErr: { backgroundColor: colors.metricBg2 },
    badgeText: {
      ...typography.labelCaption,
      fontFamily: fonts.interBold,
      fontSize: 10,
      textTransform: 'uppercase',
    },
    rolLabel: {
      ...typography.labelBold,
      fontSize: 11,
      color: colors.onSurfaceVariant,
      textTransform: 'uppercase',
    },
    pillsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.base },
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 12,
      minHeight: 44,
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    pillActiva: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryContainer,
    },
    pillDeshabilitada: { opacity: 0.5 },
    pillText: { ...typography.labelCaption, color: colors.onSurfaceVariant, fontSize: 12 },
    pillTextActiva: { color: colors.onPrimaryContainer, fontFamily: fonts.interBold },
    pillSpinner: { marginRight: 4 },
    estadoBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.base,
      minHeight: 44,
      paddingVertical: 10,
      borderRadius: borderRadius.lg,
      borderWidth: 1,
    },
    estadoBtnDesactivar: {
      borderColor: colors.metricBorder2,
      backgroundColor: colors.metricBg2,
    },
    estadoBtnActivar: {
      borderColor: colors.primaryContainer,
      backgroundColor: colors.primaryContainer,
    },
    estadoBtnText: { ...typography.buttonText, fontSize: 13 },
  });
