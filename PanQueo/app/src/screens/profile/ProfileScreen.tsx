import { useState, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Image } from 'react-native';
import {
  CakeSlice,
  Settings,
  Shield,
  BarChart3,
  HelpCircle,
  UserCog,
  Mail,
  Phone,
  ChevronRight,
  LogOut,
} from 'lucide-react-native';
import { ScreenWrapper } from '../../components/navigation/ScreenWrapper';
import { Card, Button, Icon } from '../../components/ui';
import type { LucideIcon } from '../../components/ui';
import { useAuth } from '../../auth/AuthContext';
import { useCurrency } from '../../lib/currency';
import { fonts, typography, spacing, borderRadius, shadows, tabularNums } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';

type ThemeColors = ReturnType<typeof useTheme>['colors'];

interface ProfileMenuItem {
  label: string;
  icon: LucideIcon;
  route: string;
}

export interface ProfileScreenProps {
  navigation: any;
}

const MENU_ITEMS: ProfileMenuItem[] = [
  { label: 'Productos y Recetas', icon: CakeSlice, route: 'Recipes' },
  { label: 'Configuración y Servidor', icon: Settings, route: 'Configuracion' },
  { label: 'Seguridad de la Cuenta', icon: Shield, route: 'Seguridad' },
  { label: 'Reportes y Auditoría FEFO', icon: BarChart3, route: 'Reportes' },
  { label: 'Acerca de PanQueo', icon: HelpCircle, route: 'AcercaDe' },
];

const MENU_ADMIN: ProfileMenuItem = {
  label: 'Gestión de usuarios',
  icon: UserCog,
  route: 'Usuarios',
};

const ROL_LABELS: Record<string, string> = {
  admin: 'Administrador',
  desarrollador: 'Desarrollador',
  cocinero: 'Cocinero',
  vendedor: 'Vendedor',
};

export const ProfileScreen = ({ navigation }: ProfileScreenProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const { user, logout } = useAuth();
  const { tasaTrabajo, monedaTrabajo } = useCurrency();
  const [saliendo, setSaliendo] = useState<boolean>(false);

  const esGestor = Boolean(user && (user.rol === 'admin' || user.rol === 'desarrollador'));
  const menuItems = esGestor
    ? [...MENU_ITEMS.slice(0, 3), MENU_ADMIN, ...MENU_ITEMS.slice(3)]
    : MENU_ITEMS;

  const nombreCompleto =
    [user?.nombre, user?.apellido].filter(Boolean).join(' ').trim() || 'Chef PanQueo';
  const correoMostrar = user?.email || 'Sin correo registrado';
  const telefonoMostrar = user?.telefono || 'Sin teléfono registrado';
  const rolKey = user?.rol || 'vendedor';
  const rolMostrar = ROL_LABELS[rolKey] || rolKey;
  const identificadorMostrar =
    user?.email || (user?.id != null ? `ID #${user.id}` : '—');
  const tasaLabel = tasaTrabajo
    ? `${parseFloat(String(tasaTrabajo)).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Bs/${monedaTrabajo}`
    : 'Sin tasa';

  const cerrarSesion = async () => {
    if (saliendo) return;
    setSaliendo(true);
    try {
      await logout();
    } finally {
      setSaliendo(false);
    }
  };

  return (
    <ScreenWrapper edges={[]}>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <Card style={styles.profileCard}>
          <View style={styles.avatarContainer}>
            <View style={styles.avatar}>
              <Image source={require('../../../assets/sparkle.png')} style={styles.avatarImage} />
            </View>
          </View>
          <View style={styles.profileInfo}>
            <Text style={styles.name}>{nombreCompleto}</Text>
            <View style={styles.roleBadge}>
              <Text style={styles.roleText}>{rolMostrar}</Text>
            </View>
          </View>
          <View style={styles.contactInfo}>
            <View style={styles.contactRow}>
              <Icon icon={Mail} size={16} color={colors.primary} />
              <Text style={styles.contactText}>{correoMostrar}</Text>
            </View>
            <View style={styles.contactRow}>
              <Icon icon={Phone} size={16} color={colors.primary} />
              <Text style={styles.contactText}>{telefonoMostrar}</Text>
            </View>
          </View>
          <Button
            title="Ajustes y Tema"
            variant="outline"
            onPress={() => navigation.navigate('Configuracion')}
            style={styles.editBtn}
          />
        </Card>

        <View style={styles.statsGrid}>
          <Card style={styles.statBox}>
            <Text style={styles.statBoxLabel}>Tasa BCV ({monedaTrabajo})</Text>
            <Text style={styles.statBoxValue} numberOfLines={1}>
              {tasaLabel}
            </Text>
          </Card>
          <Card style={styles.statBox}>
            <Text style={styles.statBoxLabel}>Apariencia</Text>
            <Text style={styles.statBoxValue}>
              {isDark ? 'Modo Oscuro' : 'Modo Claro'}
            </Text>
          </Card>
        </View>

        <Card style={styles.statsCard}>
          <Text style={styles.statsTitle}>INFORMACIÓN DEL SISTEMA</Text>
          <View style={styles.statRow}>
            <Text style={styles.statLabel}>Identificador</Text>
            <Text style={styles.statValue} numberOfLines={1}>
              {identificadorMostrar}
            </Text>
          </View>
          <View style={styles.statRow}>
            <Text style={styles.statLabel}>Rol Operativo</Text>
            <View style={styles.levelBadge}>
              <Text style={styles.levelText}>{rolMostrar}</Text>
            </View>
          </View>
        </Card>

        <Card style={styles.menuCard}>
          {menuItems.map((item, i) => (
            <TouchableOpacity
              key={item.route}
              style={[styles.menuItem, i < menuItems.length - 1 && styles.menuItemBorder]}
              onPress={() => navigation.navigate(item.route)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={item.label}
            >
              <View style={styles.menuIcon}>
                <Icon icon={item.icon} size={22} color={colors.primary} />
              </View>
              <Text style={styles.menuLabel}>{item.label}</Text>
              <Icon icon={ChevronRight} size={20} color={colors.outline} />
            </TouchableOpacity>
          ))}
        </Card>

        <TouchableOpacity
          style={[styles.logoutBtn, saliendo && styles.logoutBtnDisabled]}
          onPress={cerrarSesion}
          disabled={saliendo}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Cerrar Sesión"
        >
          <Icon icon={LogOut} size={18} color={colors.error} />
          <Text style={styles.logoutText}>{saliendo ? 'Cerrando sesión…' : 'Cerrar Sesión'}</Text>
        </TouchableOpacity>
      </ScrollView>
    </ScreenWrapper>
  );
};

const createStyles = (colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.surface },
    content: { padding: spacing.gutter, paddingBottom: 100, gap: spacing.sm },
    profileCard: {
      alignItems: 'center',
      padding: spacing.lg,
      gap: spacing.sm,
      borderRadius: borderRadius.xl,
    },
    avatarContainer: { alignItems: 'center' },
    avatar: {
      width: 88,
      height: 88,
      borderRadius: 44,
      borderWidth: 3,
      borderColor: colors.primaryContainer,
      overflow: 'hidden',
      backgroundColor: colors.metricBg1,
      ...shadows.sm,
    },
    avatarImage: { width: '100%', height: '100%', resizeMode: 'cover' },
    profileInfo: { alignItems: 'center', gap: spacing.xs },
    name: { ...typography.headlineMd, fontSize: 19, color: colors.onSurface, textAlign: 'center' },
    roleBadge: {
      backgroundColor: colors.metricBg1,
      borderWidth: 1,
      borderColor: colors.metricBorder1,
      paddingHorizontal: 12,
      paddingVertical: 3,
      borderRadius: borderRadius.full,
    },
    roleText: {
      ...typography.labelCaption,
      color: colors.metricText1,
      fontFamily: fonts.interBold,
    },
    contactInfo: { gap: 6, alignItems: 'center', marginVertical: 4 },
    contactRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.base },
    contactText: {
      ...typography.bodySm,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 13,
    },
    editBtn: { width: '100%', marginTop: spacing.xs },
    statsGrid: { flexDirection: 'row', gap: spacing.base },
    statBox: {
      flex: 1,
      padding: spacing.md,
      borderRadius: borderRadius.xl,
      gap: 4,
    },
    statBoxLabel: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 11 },
    statBoxValue: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.primary,
      fontSize: 14,
    },
    statsCard: { padding: spacing.md, gap: spacing.xs, borderRadius: borderRadius.xl },
    statsTitle: {
      ...typography.labelBold,
      fontSize: 11,
      color: colors.onSurfaceVariant,
      textTransform: 'uppercase',
    },
    statRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 6,
      gap: spacing.base,
    },
    statLabel: { ...typography.bodySm, color: colors.onSurfaceVariant, fontSize: 13 },
    statValue: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.onSurface,
      fontSize: 13,
      flex: 1,
      textAlign: 'right',
    },
    levelBadge: {
      backgroundColor: colors.metricBg1,
      borderWidth: 1,
      borderColor: colors.metricBorder1,
      paddingHorizontal: 10,
      paddingVertical: 3,
      borderRadius: borderRadius.md,
    },
    levelText: { ...typography.labelCaption, color: colors.metricText1, fontFamily: fonts.interBold },
    menuCard: { padding: 0, borderRadius: borderRadius.xl, overflow: 'hidden' },
    menuItem: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 56,
      paddingVertical: 12,
      paddingHorizontal: spacing.md,
      gap: spacing.sm,
    },
    menuItemBorder: { borderBottomWidth: 1, borderBottomColor: colors.borderWarm },
    menuIcon: {
      width: 38,
      height: 38,
      borderRadius: borderRadius.md,
      backgroundColor: colors.surfaceContainerLow,
      justifyContent: 'center',
      alignItems: 'center',
    },
    menuLabel: {
      ...typography.bodySm,
      flex: 1,
      color: colors.onSurface,
      fontFamily: fonts.interSemiBold,
    },
    logoutBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.base,
      minHeight: 48,
      paddingVertical: 12,
      borderRadius: borderRadius.lg,
      borderWidth: 1,
      borderColor: colors.metricBorder2,
      backgroundColor: colors.metricBg2,
      marginTop: spacing.xs,
    },
    logoutText: { ...typography.buttonText, color: colors.error, fontSize: 14 },
    logoutBtnDisabled: { opacity: 0.6 },
  });
