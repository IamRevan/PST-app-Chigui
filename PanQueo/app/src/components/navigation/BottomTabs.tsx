import { useEffect, useMemo, useState } from 'react';
import type { ComponentType } from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import type { BottomTabNavigationOptions } from '@react-navigation/bottom-tabs';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  TextInput,
  Alert,
  Linking,
  ScrollView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AlertTriangle,
  ArrowLeftRight,
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  ClipboardList,
  ExternalLink,
  Info,
  LayoutDashboard,
  LayoutGrid,
  Moon,
  RefreshCw,
  ShoppingCart,
  Sun,
  UserCog,
  Users,
} from 'lucide-react-native';
import { Icon } from '../ui/Icon';
import type { LucideIcon } from '../ui/Icon';
import { Sheet } from '../ui/Sheet';
import { PressableScale } from '../ui/Motion';
import { fonts, typography, borderRadius, spacing, tabularNums } from '../../lib/theme';
import type { ThemeColors } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';
import { useCurrency } from '../../lib/currency';
import type { CurrencyMode, TasaBase } from '../../lib/currency';
import { useAlertasInventario } from '../../lib/hooks/useInventario';

const Tab = createBottomTabNavigator();

export interface TabScreenConfig {
  name: string;
  component: ComponentType<any>;
  options?: BottomTabNavigationOptions;
}

// Iconografía oficial MVP: Lucide (homologada con PanQueo Web)
const TAB_ICONS: Record<string, LucideIcon> = {
  Dashboard: LayoutDashboard,
  Inventario: Boxes,
  Pedidos: ClipboardList,
  Clientes: Users,
  Perfil: UserCog,
};

interface TabIconProps {
  label: string;
  focused: boolean;
  colors: ThemeColors;
  styles: ReturnType<typeof createStyles>;
}

const TabIcon = ({ label, focused, colors, styles }: TabIconProps) => (
  <View style={[styles.tabIconWrap, focused && styles.tabIconWrapActive]}>
    <Icon
      icon={TAB_ICONS[label] || LayoutGrid}
      size={21}
      color={focused ? colors.accentText : colors.onSurfaceVariant}
    />
  </View>
);

const parseNum = (value: unknown): number => {
  if (typeof value === 'number') return value;
  return parseFloat(String(value ?? ''));
};

const fmtTasa = (valor: unknown): string => {
  const num = parseNum(valor);
  if (!Number.isFinite(num)) return '—';
  return num.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const GlobalHeader = ({ navigation }: { navigation: any }) => {
  const insets = useSafeAreaInsets();
  const { colors, isDark, toggleTheme } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [showCurrency, setShowCurrency] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [nuevaTasa, setNuevaTasa] = useState('');
  const [nuevaTasaEur, setNuevaTasaEur] = useState('');
  const [actualizando, setActualizando] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);

  const {
    currency,
    setCurrency,
    tasa,
    tasaEur,
    tasaBase,
    tasaTrabajo,
    monedaTrabajo,
    setTasaBase,
    tasaMeta,
    registrarTasa,
    sincronizarTasa,
  } = useCurrency();

  const { data: alertasData } = useAlertasInventario();
  const alertCount =
    alertasData?.totalAlertas ??
    (alertasData?.proximosAVencer?.length ?? 0) + (alertasData?.stockBajo?.length ?? 0);
  const alertLabel = alertCount > 99 ? '99+' : String(alertCount);

  useEffect(() => {
    if (showCurrency) {
      setNuevaTasa(tasa ? String(tasa) : '');
      setNuevaTasaEur(tasaEur ? String(tasaEur) : '');
    }
  }, [showCurrency, tasa, tasaEur]);

  const handleSelectTasaBase = async (base: TasaBase) => {
    try {
      await setTasaBase(base);
    } catch (err: any) {
      Alert.alert('Tasa no disponible', err?.message || 'Sincroniza con el BCV primero.');
    }
  };

  const handleSincronizarTasa = async () => {
    setSincronizando(true);
    try {
      const res = await sincronizarTasa();
      Alert.alert(
        'Tasas BCV actualizadas',
        `USD: ${fmtTasa(res.usd)} Bs.\nEUR: ${fmtTasa(res.eur)} Bs.`,
      );
    } catch (err: any) {
      Alert.alert('No se pudo sincronizar', err?.message || 'Revisa la conexión con el BCV');
    } finally {
      setSincronizando(false);
    }
  };

  const handleUpdateTasa = async () => {
    if (!nuevaTasa.trim() && !nuevaTasaEur.trim()) {
      Alert.alert('Valor requerido', 'Ingresa al menos una de las dos tasas (USD o EUR).');
      return;
    }
    setActualizando(true);
    try {
      const usd = nuevaTasa.trim() || (tasa ? String(tasa) : '');
      const eur = nuevaTasaEur.trim() || null;
      await registrarTasa(usd, 'Manual móvil', eur);
      Alert.alert(
        'Tasas actualizadas',
        `USD: ${fmtTasa(usd)} Bs.${eur ? `\nEUR: ${fmtTasa(eur)} Bs.` : ''}`,
      );
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'No se pudo actualizar la tasa');
    } finally {
      setActualizando(false);
    }
  };

  const getPillLabel = () => {
    const valor = tasaBase === 'eur' ? tasaEur : tasa;
    if (!Number.isFinite(parseNum(valor))) return 'Sin tasa';
    return `${tasaBase === 'eur' ? '€' : '$'} ${fmtTasa(valor)}`;
  };

  const getEstadoTasa = () => {
    if (tasaMeta?.sincronizadoEn) {
      const fecha = new Date(tasaMeta.sincronizadoEn).toLocaleString('es-VE', {
        dateStyle: 'short',
        timeStyle: 'short',
      });
      const valor = tasaMeta.fechaValor ? ` · fecha valor ${tasaMeta.fechaValor}` : '';
      return `Automático · ${tasaMeta.fuente || 'BCV'}${valor}\nÚltima sincronización: ${fecha}`;
    }
    if (tasa || tasaEur) {
      return `Tasa manual${tasaMeta?.fuente ? ` (${tasaMeta.fuente})` : ''}. Sincroniza para volver al valor oficial.`;
    }
    return 'Sin tasa registrada. Sincroniza con el BCV para empezar.';
  };

  const openStackScreen = (screenName: string) => {
    setShowMore(false);
    const parent = navigation.getParent?.();
    if (parent) {
      parent.navigate(screenName);
    } else {
      navigation.navigate(screenName);
    }
  };

  const openNotificaciones = () => openStackScreen('Notificaciones');

  const moreModules: {
    route: string;
    title: string;
    desc: string;
    icon: LucideIcon;
  }[] = [
    {
      route: 'AgendaProduccion',
      title: 'Agenda de Producción',
      desc: 'Carga diaria de cocina y comanda PDF',
      icon: CalendarDays,
    },
    {
      route: 'Recipes',
      title: 'Recetas y Productos',
      desc: 'Escandallos, porciones y costos FIFO',
      icon: BookOpen,
    },
    {
      route: 'ListaCompras',
      title: 'Lista de Compras',
      desc: 'Insumos faltantes y compras pendientes',
      icon: ShoppingCart,
    },
    {
      route: 'Reportes',
      title: 'Reportes y Cierre',
      desc: 'Producción, balance de pedidos y cierre de caja',
      icon: BarChart3,
    },
    {
      route: 'AlertasVencimiento',
      title: 'Alertas de Vencimiento',
      desc: 'Lotes próximos a vencer y stock bajo',
      icon: AlertTriangle,
    },
  ];

  const currencyOptions: { key: CurrencyMode; label: string; desc: string }[] = [
    { key: 'dual', label: 'Dual (Bs. y USD en simultáneo)', desc: 'Recomendado para repostería bimonetaria' },
    { key: 'usd', label: 'Dólares (USD $)', desc: 'Muestra únicamente importes en divisas' },
    { key: 'bs', label: 'Bolívares (Bs. Digitales / VES)', desc: `Calculado a la tasa ${monedaTrabajo}` },
  ];

  return (
    <>
      <View style={[styles.headerShell, { paddingTop: insets.top }]}>
        <View style={styles.headerInner}>
          {/* Izquierda: Logo en caja tintada + título PanQueo */}
          <PressableScale
            style={styles.brandLockup}
            onPress={() => navigation.navigate('Dashboard')}
            accessibilityRole="button"
            accessibilityLabel="PanQueo, ir al inicio"
          >
            <View style={styles.brandLogoBox}>
              <Image source={require('../../../assets/icon.png')} style={styles.brandLogo} />
            </View>
            <Text style={styles.brandTitle} numberOfLines={1}>
              PanQueo
            </Text>
          </PressableScale>

          {/* Derecha: Pill BCV + Toggle Claro/Oscuro + Campana Alertas + Avatar Sparkle */}
          <View style={styles.headerRight}>
            <PressableScale
              style={styles.currencyToggle}
              onPress={() => setShowCurrency(true)}
              hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel={`Tasas BCV, actual ${getPillLabel()}`}
            >
              <Icon icon={ArrowLeftRight} size={12} color={colors.accentText} />
              <Text style={styles.currencyPill} numberOfLines={1}>
                {getPillLabel()}
              </Text>
            </PressableScale>

            <PressableScale
              onPress={toggleTheme}
              style={styles.headerActionBtn}
              hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
            >
              <Icon
                icon={isDark ? Sun : Moon}
                size={19}
                color={colors.accentText}
              />
            </PressableScale>

            <PressableScale
              onPress={openNotificaciones}
              style={styles.headerActionBtn}
              hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel={
                alertCount > 0
                  ? `Centro de alertas: ${alertCount} activas`
                  : 'Centro de alertas: sin alertas'
              }
            >
              <Icon icon={Bell} size={20} color={colors.onSurface} />
              {alertCount > 0 && (
                <View style={styles.alertBadge}>
                  <Text style={styles.alertBadgeText}>{alertLabel}</Text>
                </View>
              )}
            </PressableScale>

            <PressableScale
              onPress={() => setShowMore(true)}
              style={styles.headerActionBtn}
              hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel="Más módulos"
            >
              <Icon icon={LayoutGrid} size={19} color={colors.onSurface} />
            </PressableScale>

            <PressableScale
              style={styles.avatar}
              onPress={() => navigation.navigate('Perfil')}
              hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel="Ir a mi perfil"
            >
              <Image source={require('../../../assets/sparkle.png')} style={styles.avatarImage} />
            </PressableScale>
          </View>
        </View>
      </View>

      <Sheet visible={showMore} onClose={() => setShowMore(false)} title="Más">
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheetContent}>
          <Text style={styles.sheetSub}>
            Accesos rápidos a producción, recetas, compras y reportes.
          </Text>
          {moreModules.map((mod) => (
            <TouchableOpacity
              key={mod.route}
              style={styles.moreItem}
              onPress={() => openStackScreen(mod.route)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={mod.title}
            >
              <View style={styles.moreItemIconWrap}>
                <Icon icon={mod.icon} size={20} color={colors.accentText} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.moreItemTitle}>{mod.title}</Text>
                <Text style={styles.moreItemDesc}>{mod.desc}</Text>
              </View>
              <Icon icon={ChevronRight} size={18} color={colors.onSurfaceVariant} />
            </TouchableOpacity>
          ))}
        </ScrollView>
      </Sheet>

      <Sheet visible={showCurrency} onClose={() => setShowCurrency(false)} title="Tasas oficiales BCV">
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.sheetContent}>
          <Text style={styles.sheetSub}>
            Dólar y euro oficiales sincronizados desde bcv.org.ve. Elige la tasa con la que quieres
            trabajar: los montos en bolívares se calculan con ella.
          </Text>

          <View style={styles.rateCardsRow}>
            <TouchableOpacity
              style={[styles.rateSelectCard, tasaBase === 'usd' && styles.rateSelectCardActive]}
              onPress={() => handleSelectTasaBase('usd')}
              activeOpacity={0.8}
            >
              {tasaBase === 'usd' && (
                <View style={styles.rateInUse}>
                  <Icon icon={Check} size={9} color={colors.onPrimary} />
                  <Text style={styles.rateInUseText}>EN USO</Text>
                </View>
              )}
              <Text style={styles.rateCur}>$ USD</Text>
              <Text style={styles.rateValueBig}>{fmtTasa(tasa)}</Text>
              <Text style={styles.rateUnit}>Bs. por 1 USD</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.rateSelectCard, tasaBase === 'eur' && styles.rateSelectCardActive]}
              onPress={() => handleSelectTasaBase('eur')}
              activeOpacity={0.8}
            >
              {tasaBase === 'eur' && (
                <View style={styles.rateInUse}>
                  <Icon icon={Check} size={9} color={colors.onPrimary} />
                  <Text style={styles.rateInUseText}>EN USO</Text>
                </View>
              )}
              <Text style={styles.rateCur}>€ EUR</Text>
              <Text style={styles.rateValueBig}>{fmtTasa(tasaEur)}</Text>
              <Text style={styles.rateUnit}>Bs. por 1 EUR</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.tasaHint}>
            Trabajando con la tasa del{' '}
            <Text style={styles.tasaHintStrong}>{tasaBase === 'eur' ? 'euro' : 'dólar'}</Text>
            {Number.isFinite(parseNum(tasaTrabajo))
              ? `: 1 ${monedaTrabajo} = ${fmtTasa(tasaTrabajo)} Bs.`
              : ''}
            {' · '}los montos en bolívares usan esta tasa.
          </Text>

          <View style={styles.tasaStatusBox}>
            <Icon
              icon={tasaMeta?.sincronizadoEn ? CheckCircle2 : Info}
              size={15}
              color={tasaMeta?.sincronizadoEn ? colors.accentText : colors.onSurfaceVariant}
            />
            <Text style={styles.tasaStatusText}>{getEstadoTasa()}</Text>
          </View>

          <TouchableOpacity
            style={[styles.syncBtn, sincronizando && { opacity: 0.6 }]}
            onPress={handleSincronizarTasa}
            disabled={sincronizando}
            activeOpacity={0.8}
          >
            <Icon icon={RefreshCw} size={18} color={colors.onPrimary} />
            <Text style={styles.syncBtnText}>
              {sincronizando ? 'Sincronizando…' : 'Sincronizar ahora con el BCV'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => Linking.openURL('https://www.bcv.org.ve/')}
            activeOpacity={0.7}
            style={styles.tasaLinkBtn}
          >
            <Icon icon={ExternalLink} size={13} color={colors.onSurfaceVariant} />
            <Text style={styles.tasaLink}>Ver tasas en bcv.org.ve</Text>
          </TouchableOpacity>

          <Text style={[styles.sectionSubtitle, { marginTop: spacing.md }]}>Modo de visualización</Text>
          {currencyOptions.map((opt) => {
            const isSelected = currency === opt.key;
            return (
              <TouchableOpacity
                key={opt.key}
                style={[styles.currencyOption, isSelected && styles.currencyOptionActive]}
                onPress={() => {
                  setCurrency(opt.key);
                  setShowCurrency(false);
                }}
                activeOpacity={0.7}
              >
                <Icon
                  icon={isSelected ? CheckCircle2 : Circle}
                  size={20}
                  color={isSelected ? colors.accentText : colors.onSurfaceVariant}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.currencyOptionText, isSelected && styles.currencyOptionTextActive]}>
                    {opt.label}
                  </Text>
                  <Text style={styles.currencyOptionDesc}>{opt.desc}</Text>
                </View>
              </TouchableOpacity>
            );
          })}

          <View style={styles.tasaUpdateBox}>
            <Text style={styles.tasaUpdateTitle}>Ajuste manual (opcional)</Text>
            <Text style={styles.tasaUpdateSub}>
              Solo si necesitas fijar un valor distinto al oficial. Se guardan las dos tasas.
            </Text>
            <Text style={styles.tasaFieldLabel}>Bs. por 1 USD</Text>
            <TextInput
              style={styles.tasaInput}
              placeholder={tasa ? String(tasa) : 'Ej: 888.12'}
              placeholderTextColor={colors.onSurfaceVariant}
              keyboardType="numeric"
              value={nuevaTasa}
              onChangeText={setNuevaTasa}
            />
            <Text style={styles.tasaFieldLabel}>Bs. por 1 EUR</Text>
            <TextInput
              style={styles.tasaInput}
              placeholder={tasaEur ? String(tasaEur) : 'Ej: 989.72'}
              placeholderTextColor={colors.onSurfaceVariant}
              keyboardType="numeric"
              value={nuevaTasaEur}
              onChangeText={setNuevaTasaEur}
            />
            <TouchableOpacity
              style={[styles.tasaSaveBtn, styles.tasaSaveBtnWide, actualizando && { opacity: 0.6 }]}
              onPress={handleUpdateTasa}
              disabled={actualizando}
            >
              <Text style={styles.tasaSaveBtnText}>
                {actualizando ? 'Guardando…' : 'Guardar tasas manuales'}
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </Sheet>
    </>
  );
};

export const createBottomTabs = (screens: TabScreenConfig[]) => {
  return function BottomTabsNavigator() {
    const insets = useSafeAreaInsets();
    const { colors, isDark } = useTheme();
    const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
    // En Android e iOS, ajustamos dinámicamente la altura para que la barra de navegación del sistema
    // (Atrás, Inicio, Recientes o la píldora de gestos) nunca se superponga con los ítems del tab bar.
    const bottomInset = insets.bottom > 0 ? insets.bottom : (Platform.OS === 'android' ? 12 : 8);
    const tabHeight = 64 + bottomInset;

    return (
      <Tab.Navigator
        id={undefined}
        screenOptions={({ route }) => ({
          tabBarIcon: ({ focused }) => (
            <TabIcon label={route.name} focused={focused} colors={colors} styles={styles} />
          ),
          tabBarActiveTintColor: colors.accentText,
          tabBarInactiveTintColor: colors.onSurfaceVariant,
          tabBarStyle: [
            styles.tabBar,
            {
              height: tabHeight,
              paddingBottom: bottomInset,
            },
          ],
          tabBarLabelStyle: styles.tabLabel,
          tabBarItemStyle: styles.tabItem,
          headerShown: true,
          header: ({ navigation }) => <GlobalHeader navigation={navigation} />,
        })}
      >
        {screens.map(({ name, component, options }) => (
          <Tab.Screen
            key={name}
            name={name}
            component={component}
            options={{
              title: name,
              ...options,
            }}
          />
        ))}
      </Tab.Navigator>
    );
  };
};

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  tabBar: {
    backgroundColor: colors.surfaceContainerLowest,
    borderTopWidth: 1,
    borderTopColor: colors.borderWarm,
    paddingTop: 6,
    shadowColor: isDark ? '#000000' : '#261a00',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: isDark ? 0.25 : 0.05,
    shadowRadius: 6,
    elevation: 4,
  },
  tabIconWrap: {
    width: 52,
    height: 30,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabIconWrapActive: {
    backgroundColor: isDark ? colors.warnBg : '#ffc10726',
  },
  tabItem: {
    paddingHorizontal: 4,
    borderRadius: borderRadius.lg,
  },
  tabLabel: {
    ...typography.labelCaption,
    fontFamily: fonts.interSemiBold,
    fontSize: 11,
    marginTop: 2,
  },
  headerShell: {
    backgroundColor: colors.surfaceContainerLowest,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderWarm,
  },
  headerInner: {
    height: 58,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  brandLockup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    minWidth: 0,
    minHeight: 40,
  },
  brandLogoBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: '#ffc10726',
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandLogo: {
    width: '100%',
    height: '100%',
    resizeMode: 'contain',
  },
  brandTitle: {
    fontFamily: fonts.poppinsBold,
    fontSize: 16,
    lineHeight: 20,
    letterSpacing: -0.3,
    color: colors.accentText,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  currencyToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 40,
    minWidth: 40,
    backgroundColor: colors.warnBg,
    borderRadius: borderRadius.full,
    paddingHorizontal: 9,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  currencyPill: {
    ...tabularNums,
    fontFamily: fonts.interBold,
    fontSize: 11.5,
    lineHeight: 15,
    color: colors.accentText,
  },
  headerActionBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceContainerLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: '#ba1a1a',
    borderWidth: 1.5,
    borderColor: colors.surfaceContainerLowest,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertBadgeText: {
    ...tabularNums,
    fontFamily: fonts.interBold,
    fontSize: 10,
    lineHeight: 12,
    color: '#ffffff',
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: colors.primaryContainer,
    overflow: 'hidden',
    backgroundColor: colors.surfaceContainerLow,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  sheetContent: { paddingBottom: spacing.xs },
  sheetSub: {
    ...typography.metadata,
    color: colors.onSurfaceVariant,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: spacing.md,
  },
  rateCardsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  rateSelectCard: {
    flex: 1,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.lg,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    gap: 2,
  },
  rateSelectCardActive: {
    borderColor: colors.accentText,
    backgroundColor: colors.warnBg,
  },
  rateInUse: {
    position: 'absolute',
    top: 6,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: borderRadius.full,
    backgroundColor: colors.primary,
  },
  rateInUseText: {
    ...typography.labelCaption,
    fontFamily: fonts.interBold,
    color: colors.onPrimary,
    fontSize: 8,
    letterSpacing: 0.3,
  },
  rateCur: {
    ...typography.labelCaption,
    fontFamily: fonts.interBold,
    color: colors.accentText,
    letterSpacing: 0.4,
  },
  rateValueBig: {
    ...typography.headlineMd,
    ...tabularNums,
    color: colors.onSurface,
    marginTop: 2,
  },
  rateUnit: {
    ...typography.metadata,
    color: colors.onSurfaceVariant,
    fontSize: 10,
  },
  tasaHint: {
    ...typography.metadata,
    color: colors.onSurfaceVariant,
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: spacing.sm,
  },
  tasaHintStrong: { color: colors.accentText, fontFamily: fonts.interBold },
  tasaStatusBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.lg,
    padding: spacing.sm,
    marginTop: spacing.sm,
  },
  tasaStatusText: {
    ...typography.metadata,
    color: colors.onSurfaceVariant,
    fontSize: 11,
    lineHeight: 15,
    flex: 1,
  },
  syncBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 44,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.primary,
    marginTop: spacing.md,
  },
  syncBtnText: {
    ...typography.buttonText,
    color: colors.onPrimary,
    fontSize: 14,
  },
  tasaLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minHeight: 40,
    paddingVertical: spacing.xs,
    marginTop: 2,
  },
  tasaLink: {
    ...typography.metadata,
    color: colors.onSurfaceVariant,
    fontSize: 11,
    textDecorationLine: 'underline',
  },
  sectionSubtitle: {
    ...typography.labelBold,
    color: colors.onSurfaceVariant,
    marginBottom: spacing.sm,
    textTransform: 'uppercase',
    fontSize: 12,
  },
  currencyOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.xs,
    backgroundColor: colors.surfaceContainerLow,
  },
  currencyOptionActive: {
    backgroundColor: colors.warnBg,
    borderColor: colors.borderStrong,
  },
  currencyOptionText: { ...typography.bodyMd, fontFamily: fonts.interMedium, color: colors.onSurface },
  currencyOptionTextActive: { color: colors.accentText, fontFamily: fonts.interBold },
  currencyOptionDesc: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 11 },
  tasaUpdateBox: {
    marginTop: spacing.md,
    paddingTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  tasaUpdateTitle: {
    ...typography.labelBold,
    color: colors.onSurface,
    marginBottom: 2,
  },
  tasaUpdateSub: {
    ...typography.metadata,
    color: colors.onSurfaceVariant,
    fontSize: 11,
    lineHeight: 15,
    marginBottom: spacing.xs,
  },
  tasaFieldLabel: {
    ...typography.labelCaption,
    color: colors.onSurfaceVariant,
    marginTop: spacing.xs,
    marginBottom: 3,
  },
  tasaInput: {
    width: '100%',
    minHeight: 44,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing.md,
    fontFamily: fonts.interRegular,
    ...tabularNums,
    fontSize: 15,
    color: colors.onSurface,
  },
  tasaSaveBtn: {
    minHeight: 44,
    backgroundColor: colors.primary,
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tasaSaveBtnWide: {
    width: '100%',
    marginTop: spacing.sm,
  },
  tasaSaveBtnText: {
    ...typography.buttonText,
    color: colors.onPrimary,
    fontSize: 14,
  },
  moreItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 56,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceContainerLow,
    marginBottom: spacing.xs,
  },
  moreItemIconWrap: {
    width: 38,
    height: 38,
    borderRadius: borderRadius.md,
    backgroundColor: colors.warnBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreItemTitle: {
    ...typography.bodyMd,
    fontFamily: fonts.interSemiBold,
    color: colors.onSurface,
  },
  moreItemDesc: {
    ...typography.metadata,
    color: colors.onSurfaceVariant,
    fontSize: 11.5,
    marginTop: 1,
  },
});
