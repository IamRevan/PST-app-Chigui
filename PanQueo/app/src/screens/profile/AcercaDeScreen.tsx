import { useState, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Image } from 'react-native';
import {
  FileText,
  ShieldCheck,
  HelpCircle,
  ArrowLeft,
  BadgeCheck,
  Shield,
  ChevronRight,
} from 'lucide-react-native';
import { ScreenWrapper } from '../../components/navigation/ScreenWrapper';
import { CenterModal } from '../../components/ui/Modal';
import { Button, Icon } from '../../components/ui';
import type { LucideIcon } from '../../components/ui';
import { typography, spacing, borderRadius, shadows, tabularNums } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';

type ThemeColors = ReturnType<typeof useTheme>['colors'];

interface AcercaDeLink {
  icon: LucideIcon;
  label: string;
  content: string;
}

export interface AcercaDeScreenProps {
  navigation: any;
}

const LINKS: AcercaDeLink[] = [
  {
    icon: FileText,
    label: 'Términos y Condiciones',
    content: 'Uso interno operativo para Inversiones Dulsal Johanel C.A. Todos los movimientos de inventario, pedidos y finanzas quedan auditados con trazabilidad FEFO.',
  },
  {
    icon: ShieldCheck,
    label: 'Política de Privacidad',
    content: 'Las credenciales, sesiones activas y códigos de verificación en dos pasos (MFA) se almacenan cifrados y nunca se comparten con terceros.',
  },
  {
    icon: HelpCircle,
    label: 'Preguntas Frecuentes (FAQ)',
    content: 'Para sincronizar tasas BCV o cambiar entre tema Claro y Oscuro, ingresa en Perfil > Configuración y Servidor.',
  },
];

export const AcercaDeScreen = ({ navigation }: AcercaDeScreenProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [selectedInfo, setSelectedInfo] = useState<AcercaDeLink | null>(null);

  return (
    <ScreenWrapper>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <View style={styles.headerRow}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Volver"
          >
            <Icon icon={ArrowLeft} size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.title}>Acerca de PanQueo</Text>
          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.logoSection}>
          <View style={styles.logoBox}>
            <Image
              source={require('../../../assets/sparkle.png')}
              style={styles.logoImg}
            />
          </View>
          <Text style={styles.appName}>PanQueo</Text>
          <View style={styles.versionBadge}>
            <Text style={styles.versionText}>Versión 1.0.0 · SDK 58</Text>
          </View>
        </View>

        <View style={styles.badgesRow}>
          <View style={styles.badge}>
            <View style={styles.badgeIcon}>
              <Icon icon={BadgeCheck} size={32} color={colors.primary} />
            </View>
            <Text style={styles.badgeTitle}>ISO 25010</Text>
            <Text style={styles.badgeSub}>Calidad Software</Text>
          </View>
          <View style={styles.badge}>
            <View style={styles.badgeIcon}>
              <Icon icon={Shield} size={32} color={colors.primary} />
            </View>
            <Text style={styles.badgeTitle}>ISO 27001</Text>
            <Text style={styles.badgeSub}>Seguridad Datos</Text>
          </View>
        </View>

        <View style={styles.linksSection}>
          {LINKS.map((item) => (
            <TouchableOpacity
              key={item.label}
              style={styles.linkItem}
              activeOpacity={0.7}
              onPress={() => setSelectedInfo(item)}
              accessibilityRole="button"
              accessibilityLabel={item.label}
            >
              <View style={styles.linkLeft}>
                <Icon icon={item.icon} size={22} color={colors.primary} />
                <Text style={styles.linkLabel}>{item.label}</Text>
              </View>
              <Icon icon={ChevronRight} size={20} color={colors.outline} />
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>© 2026 PanQueo. Inversiones Dulsal Johanel C.A.</Text>
        </View>
      </ScrollView>

      <CenterModal
        visible={Boolean(selectedInfo)}
        onClose={() => setSelectedInfo(null)}
        title={selectedInfo?.label || ''}
      >
        <Text style={styles.modalBody}>{selectedInfo?.content}</Text>
        <Button
          title="Cerrar"
          variant="primary"
          onPress={() => setSelectedInfo(null)}
          style={styles.modalBtn}
        />
      </CenterModal>
    </ScreenWrapper>
  );
};

const createStyles = (colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.surface },
    content: { padding: spacing.gutter, paddingBottom: 40, gap: spacing.lg, alignItems: 'center' },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      alignSelf: 'stretch',
      paddingTop: 4,
    },
    backBtn: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerLow,
      justifyContent: 'center',
      alignItems: 'center',
    },
    headerSpacer: { width: 44 },
    title: { ...typography.titleSm, color: colors.onSurface },
    logoSection: { alignItems: 'center', gap: spacing.xs },
    logoBox: {
      width: 96,
      height: 96,
      borderRadius: 24,
      backgroundColor: colors.metricBg1,
      alignItems: 'center',
      justifyContent: 'center',
      ...shadows.md,
      borderWidth: 2,
      borderColor: colors.primaryContainer,
      overflow: 'hidden',
    },
    logoImg: { width: 76, height: 76, resizeMode: 'contain' },
    appName: { ...typography.displayLg, color: colors.primary, marginTop: spacing.sm },
    versionBadge: {
      backgroundColor: colors.primaryContainer,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: borderRadius.full,
    },
    versionText: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.onPrimaryContainer,
      fontSize: 12,
    },
    badgesRow: { flexDirection: 'row', gap: spacing.md, justifyContent: 'center', alignSelf: 'stretch' },
    badge: {
      flex: 1,
      alignItems: 'center',
      padding: spacing.md,
      borderRadius: borderRadius.xl,
      backgroundColor: colors.surfaceContainerLowest,
      ...shadows.sm,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    badgeIcon: { marginBottom: spacing.xs },
    badgeTitle: { ...typography.labelBold, ...tabularNums, color: colors.onSurface },
    badgeSub: {
      ...typography.metadata,
      fontSize: 10,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
      color: colors.onSurfaceVariant,
      marginTop: 2,
    },
    linksSection: { alignSelf: 'stretch', gap: spacing.base },
    linkItem: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      backgroundColor: colors.surfaceContainerLowest,
      minHeight: 52,
      padding: spacing.md,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      ...shadows.sm,
    },
    linkLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 },
    linkLabel: { ...typography.bodyMd, color: colors.onSurface, fontSize: 14 },
    footer: { marginTop: spacing.md, alignItems: 'center' },
    footerText: { ...typography.bodySm, ...tabularNums, color: colors.onSurfaceVariant, textAlign: 'center' },
    modalBody: { ...typography.bodySm, color: colors.onSurfaceVariant, lineHeight: 20 },
    modalBtn: { marginTop: spacing.md },
  });
