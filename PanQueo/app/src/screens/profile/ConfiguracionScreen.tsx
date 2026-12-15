import { useState, useEffect, useMemo, ComponentProps } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { ScreenWrapper } from '../../components/navigation/ScreenWrapper';
import { Button, Card } from '../../components/ui';
import { CenterModal, SheetModal } from '../../components/ui/Modal';
import { fonts, typography, spacing, borderRadius, tabularNums } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';
import { useCurrency } from '../../lib/currency';
import { getItem, setItem } from '../../lib/utils/storage';
import { STORAGE_KEYS, getDefaultApiUrl } from '../../lib/utils/constants';
import apiClient from '../../lib/api/client';
import { ENDPOINTS } from '../../lib/api/endpoints';

type ThemeColors = ReturnType<typeof useTheme>['colors'];
type MaterialIconName = ComponentProps<typeof MaterialIcons>['name'];
type ConnectionStatus = 'ok' | 'error' | null;
type TasaBase = 'usd' | 'eur';
type CurrencyMode = 'dual' | 'usd' | 'bs';
type ThemeMode = 'light' | 'dark';

export interface ConfiguracionScreenProps {
  navigation: any;
}

const THEME_OPTIONS: Array<{ key: ThemeMode; label: string; icon: MaterialIconName }> = [
  { key: 'light', label: 'Claro', icon: 'light-mode' },
  { key: 'dark', label: 'Oscuro', icon: 'dark-mode' },
];

export const ConfiguracionScreen = ({ navigation }: ConfiguracionScreenProps) => {
  const { mode, isDark, colors, setMode } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [showSuccess, setShowSuccess] = useState<boolean>(false);
  const [apiUrl, setApiUrl] = useState<string>('');
  const [testingConnection, setTestingConnection] = useState<boolean>(false);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>(null);
  const [showCurrencyModal, setShowCurrencyModal] = useState<boolean>(false);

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
  const [tasaInput, setTasaInput] = useState<string>('');
  const [tasaEurInput, setTasaEurInput] = useState<string>('');
  const [syncingTasa, setSyncingTasa] = useState<boolean>(false);

  const fmtTasa = (valor: number | string | null | undefined): string => {
    const num = parseFloat(String(valor ?? ''));
    if (!Number.isFinite(num)) return '—';
    return num.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const handleSincronizarTasa = async () => {
    setSyncingTasa(true);
    try {
      const res = await sincronizarTasa();
      Alert.alert(
        'Tasas BCV actualizadas',
        `USD: ${fmtTasa(res.usd)} Bs.\nEUR: ${fmtTasa(res.eur)} Bs.`,
      );
    } catch (err: any) {
      Alert.alert('No se pudo sincronizar', err?.message || 'Revisa la conexión con el BCV');
    } finally {
      setSyncingTasa(false);
    }
  };

  const handleSelectTasaBase = async (base: TasaBase) => {
    try {
      await setTasaBase(base);
    } catch (err: any) {
      Alert.alert('Tasa no disponible', err?.message || 'Tasa no disponible');
    }
  };

  useEffect(() => {
    (async () => {
      const savedUrl = await getItem(STORAGE_KEYS.API_URL);
      setApiUrl(savedUrl || getDefaultApiUrl());
    })();
  }, []);

  const handleTestConnection = async () => {
    setTestingConnection(true);
    setConnectionStatus(null);
    try {
      const cleanUrl = (apiUrl || getDefaultApiUrl()).trim().replace(/\/+$/, '');
      const res = await apiClient.get(ENDPOINTS.HEALTH, {
        baseURL: cleanUrl,
        skipStoredBaseUrl: true,
        timeout: 5000,
      } as any);
      if (res.data?.status === 'success' || res.status === 200) {
        setConnectionStatus('ok');
        Alert.alert('¡Conexión Exitosa!', `Servidor PanQueo respondiendo en: ${cleanUrl}`);
      } else {
        setConnectionStatus('error');
        Alert.alert('Aviso', 'El servidor respondió pero con código inesperado.');
      }
    } catch (err: any) {
      setConnectionStatus('error');
      Alert.alert(
        'Fallo de Conexión',
        `No se pudo conectar a ${apiUrl}.\nDetalle: ${err?.message || 'Sin respuesta'}`,
      );
    } finally {
      setTestingConnection(false);
    }
  };

  const handleSave = async () => {
    try {
      if (apiUrl.trim()) {
        await setItem(STORAGE_KEYS.API_URL, apiUrl.trim().replace(/\/+$/, ''));
      }
      if (tasaInput.trim() || tasaEurInput.trim()) {
        await registrarTasa(
          tasaInput.trim() || String(tasa ?? ''),
          'Configuración Móvil',
          tasaEurInput.trim() || null,
        );
      }
      setShowSuccess(true);
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'No se pudo guardar la configuración');
    }
  };

  const getCurrencyLabel = () => {
    if (currency === 'usd') return 'Dólares (USD $)';
    if (currency === 'bs') return 'Bolívares (Bs. Digitales)';
    return 'Dual (Bs. y USD en simultáneo)';
  };

  const currencyOptions: Array<{ key: CurrencyMode; label: string; desc: string }> = [
    { key: 'dual', label: 'Dual (Bs. y USD en simultáneo)', desc: 'Muestra importes en ambas monedas' },
    { key: 'usd', label: 'Dólares (USD $)', desc: 'Precios base de venta' },
    { key: 'bs', label: 'Bolívares (Bs. Digitales / VES)', desc: `Precios convertidos a tasa ${monedaTrabajo}` },
  ];

  return (
    <ScreenWrapper>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          style={styles.container}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.headerRow}>
            <TouchableOpacity
              onPress={() => navigation.goBack()}
              style={styles.backBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Volver"
            >
              <MaterialIcons name="arrow-back" size={24} color={colors.onSurface} />
            </TouchableOpacity>
            <View style={styles.headerTextWrap}>
              <Text style={styles.title}>Configuración</Text>
              <Text style={styles.subtitle}>Sincronización, conectividad y preferencias</Text>
            </View>
          </View>

          <Card style={styles.card}>
            {/* Apariencia y Tema */}
            <View style={styles.sectionHeader}>
              <MaterialIcons name="tune" size={20} color={colors.primary} />
              <Text style={styles.sectionTitle}>Apariencia y Tema</Text>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Tema de la aplicación</Text>
              <View style={styles.themeRow}>
                {THEME_OPTIONS.map((opt) => {
                  const active = mode === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      style={[styles.themeOption, active && styles.themeOptionActive]}
                      onPress={() => setMode(opt.key)}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel={`Tema ${opt.label}`}
                      accessibilityState={{ selected: active }}
                    >
                      <MaterialIcons
                        name={opt.icon}
                        size={18}
                        color={active ? colors.metricText1 : colors.onSurfaceVariant}
                      />
                      <Text style={[styles.themeOptionText, active && styles.themeOptionTextActive]}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Servidor API Backend */}
            <View style={[styles.sectionHeader, { marginTop: spacing.sm }]}>
              <MaterialIcons name="dns" size={20} color={colors.primary} />
              <Text style={styles.sectionTitle}>Conexión con el Servidor API</Text>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>URL Base del Backend</Text>
              <View style={styles.inputContainer}>
                <TextInput
                  style={styles.textInput}
                  value={apiUrl}
                  onChangeText={setApiUrl}
                  placeholder="http://192.168.1.X:3000 o http://localhost:3000"
                  placeholderTextColor={colors.outline}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
              </View>
              <Text style={styles.helperText}>
                En móvil físico: usa la IP local de tu PC en la misma red Wi-Fi (ej: http://192.168.1.15:3000). En emulador: http://10.0.2.2:3000.
              </Text>
              <View style={styles.testRow}>
                <TouchableOpacity
                  style={[styles.testBtn, testingConnection && { opacity: 0.6 }]}
                  onPress={handleTestConnection}
                  disabled={testingConnection}
                >
                  <MaterialIcons
                    name={
                      connectionStatus === 'ok'
                        ? 'check-circle'
                        : connectionStatus === 'error'
                          ? 'error'
                          : 'wifi'
                    }
                    size={18}
                    color={
                      connectionStatus === 'ok'
                        ? colors.tertiary
                        : connectionStatus === 'error'
                          ? colors.error
                          : colors.primary
                    }
                  />
                  <Text style={styles.testBtnText}>
                    {testingConnection ? 'Probando...' : 'Probar conexión API'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Moneda y Tasa */}
            <View style={[styles.sectionHeader, { marginTop: spacing.sm }]}>
              <MaterialIcons name="payments" size={20} color={colors.primary} />
              <Text style={styles.sectionTitle}>Bimoneda y Finanzas</Text>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Modo de Moneda Activo</Text>
              <TouchableOpacity style={styles.select} onPress={() => setShowCurrencyModal(true)}>
                <Text style={styles.selectText}>{getCurrencyLabel()}</Text>
                <MaterialIcons name="expand-more" size={20} color={colors.outline} />
              </TouchableOpacity>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Tasas oficiales BCV (automáticas)</Text>
              <Text style={styles.helperText}>
                Elige con qué tasa se calculan los bolívares.
              </Text>
              <View style={styles.tasasGrid}>
                <TouchableOpacity
                  style={[styles.tasaCard, tasaBase === 'usd' && styles.tasaCardActive]}
                  onPress={() => handleSelectTasaBase('usd')}
                  activeOpacity={0.8}
                >
                  {tasaBase === 'usd' && (
                    <View style={styles.tasaBadge}>
                      <MaterialIcons name="check" size={10} color={colors.onPrimary} />
                      <Text style={styles.tasaBadgeText}>EN USO</Text>
                    </View>
                  )}
                  <Text style={styles.tasaCur}>$ USD</Text>
                  <Text style={styles.tasaValue}>{fmtTasa(tasa)}</Text>
                  <Text style={styles.tasaUnit}>Bs. por 1 USD</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.tasaCard, tasaBase === 'eur' && styles.tasaCardActive]}
                  onPress={() => handleSelectTasaBase('eur')}
                  activeOpacity={0.8}
                >
                  {tasaBase === 'eur' && (
                    <View style={styles.tasaBadge}>
                      <MaterialIcons name="check" size={10} color={colors.onPrimary} />
                      <Text style={styles.tasaBadgeText}>EN USO</Text>
                    </View>
                  )}
                  <Text style={styles.tasaCur}>€ EUR</Text>
                  <Text style={styles.tasaValue}>{fmtTasa(tasaEur)}</Text>
                  <Text style={styles.tasaUnit}>Bs. por 1 EUR</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.helperText}>
                {tasaBase === 'eur' ? 'Trabajando con tasa EUR' : 'Trabajando con tasa USD'}
                {tasaTrabajo ? `: 1 ${monedaTrabajo} = ${fmtTasa(tasaTrabajo)} Bs.` : ''}
                {tasaMeta?.sincronizadoEn
                  ? `\nAutomático · ${tasaMeta.fuente || 'BCV'} · fecha valor ${tasaMeta.fechaValor || 'n/d'}`
                  : tasa
                    ? `\nTasa manual${tasaMeta?.fuente ? ` (${tasaMeta.fuente})` : ''}`
                    : '\nSin tasa oficial registrada'}
              </Text>
              <TouchableOpacity
                style={[styles.syncTasaBtn, syncingTasa && { opacity: 0.6 }]}
                onPress={handleSincronizarTasa}
                disabled={syncingTasa}
              >
                <MaterialIcons name="sync" size={18} color={colors.onPrimary} />
                <Text style={styles.syncTasaBtnText}>
                  {syncingTasa ? 'Consultando BCV...' : 'Sincronizar ahora con el BCV'}
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.field}>
              <Text style={styles.label}>Ajuste manual de tasas (opcional)</Text>
              <View style={styles.inputContainer}>
                <TextInput
                  style={styles.textInput}
                  value={tasaInput}
                  onChangeText={setTasaInput}
                  placeholder={tasa ? `USD actual: ${fmtTasa(tasa)} Bs.` : 'Bs. por 1 USD'}
                  placeholderTextColor={colors.outline}
                  keyboardType="numeric"
                />
              </View>
              <View style={[styles.inputContainer, { marginTop: spacing.base }]}>
                <TextInput
                  style={styles.textInput}
                  value={tasaEurInput}
                  onChangeText={setTasaEurInput}
                  placeholder={tasaEur ? `EUR actual: ${fmtTasa(tasaEur)} Bs.` : 'Bs. por 1 EUR'}
                  placeholderTextColor={colors.outline}
                  keyboardType="numeric"
                />
              </View>
              <Text style={styles.helperText}>
                Si guardas un valor manual se sobrescribe la tasa automática hasta la próxima sincronización.
              </Text>
            </View>

            <View style={styles.infoNoteBox}>
              <MaterialIcons name="notifications-active" size={18} color={colors.primary} />
              <Text style={styles.infoNoteText}>
                Las alertas de stock bajo y vencimientos están disponibles en Notificaciones y en Inventario.
              </Text>
            </View>

            <Button
              title="Guardar Configuración"
              variant="primary"
              onPress={handleSave}
              style={styles.saveBtn}
            />
          </Card>

          <Text style={styles.footnote}>PanQueo v1.0.0 · Inversiones Dulsal Johanel C.A.</Text>
        </ScrollView>
      </KeyboardAvoidingView>

      <SheetModal
        visible={showCurrencyModal}
        onClose={() => setShowCurrencyModal(false)}
        title="Seleccionar Moneda"
      >
        {currencyOptions.map((opt) => {
          const active = currency === opt.key;
          return (
            <TouchableOpacity
              key={opt.key}
              style={[styles.currencyOption, active && styles.currencyOptionActive]}
              onPress={() => {
                setCurrency(opt.key);
                setShowCurrencyModal(false);
              }}
            >
              <MaterialIcons
                name={active ? 'radio-button-checked' : 'radio-button-unchecked'}
                size={20}
                color={active ? colors.primary : colors.outline}
              />
              <View style={styles.currencyOptionBody}>
                <Text style={[styles.currencyOptionText, active && styles.currencyOptionTextActive]}>
                  {opt.label}
                </Text>
                <Text style={styles.currencyOptionDesc}>{opt.desc}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </SheetModal>

      <CenterModal
        visible={showSuccess}
        onClose={() => setShowSuccess(false)}
        title="Configuración Aplicada"
      >
        <View style={styles.successRow}>
          <MaterialIcons name="check-circle" size={24} color={colors.tertiary} />
          <Text style={styles.successDesc}>Tus parámetros de red y tasas se han guardado con éxito.</Text>
        </View>
        <Button
          title="Entendido"
          variant="primary"
          onPress={() => setShowSuccess(false)}
          style={styles.modalOkBtn}
        />
      </CenterModal>
    </ScreenWrapper>
  );
};

const createStyles = (colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.surface },
    content: { padding: spacing.gutter, paddingBottom: 40, gap: spacing.md },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingTop: 4,
    },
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
    card: { gap: spacing.md, padding: spacing.lg, borderRadius: borderRadius.xl },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.base,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderWarm,
      paddingBottom: spacing.xs,
    },
    sectionTitle: {
      ...typography.labelBold,
      color: colors.primary,
      fontSize: 13,
      textTransform: 'uppercase',
    },
    field: { gap: spacing.base },
    label: { ...typography.labelBold, color: colors.onSurface, fontSize: 13 },
    inputContainer: {
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      borderRadius: borderRadius.md,
      paddingHorizontal: spacing.md,
      minHeight: 46,
      justifyContent: 'center',
    },
    textInput: {
      ...typography.bodySm,
      ...tabularNums,
      color: colors.onSurface,
      paddingVertical: 8,
    },
    helperText: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11,
    },
    tasasGrid: { flexDirection: 'row', gap: spacing.base },
    tasaCard: {
      flex: 1,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      borderRadius: borderRadius.lg,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
      minHeight: 76,
      gap: 2,
    },
    tasaCardActive: {
      borderColor: colors.primary,
      backgroundColor: colors.metricBg1,
    },
    tasaBadge: {
      position: 'absolute',
      top: 6,
      right: 6,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: borderRadius.full,
      backgroundColor: colors.primary,
    },
    tasaBadgeText: {
      ...typography.labelCaption,
      color: colors.onPrimary,
      fontSize: 8,
      letterSpacing: 0.3,
    },
    tasaCur: {
      ...typography.labelCaption,
      color: colors.onSurfaceVariant,
      fontSize: 11,
      letterSpacing: 0.4,
    },
    tasaValue: {
      ...typography.valueDisplay,
      ...tabularNums,
      color: colors.primary,
      fontSize: 20,
    },
    tasaUnit: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 10 },
    syncTasaBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.base,
      backgroundColor: colors.primary,
      borderRadius: borderRadius.lg,
      minHeight: 44,
      marginTop: spacing.xs,
    },
    syncTasaBtnText: { ...typography.labelBold, color: colors.onPrimary, fontSize: 13 },
    testRow: { marginTop: 2 },
    testBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.base,
      alignSelf: 'flex-start',
      minHeight: 44,
      paddingVertical: 8,
      paddingHorizontal: 14,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    testBtnText: { ...typography.labelBold, fontSize: 12, color: colors.onSurface },
    select: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      borderRadius: borderRadius.md,
      paddingHorizontal: spacing.md,
      minHeight: 46,
    },
    selectText: { ...typography.bodyMd, fontSize: 14, color: colors.onSurface },
    themeRow: {
      flexDirection: 'row',
      gap: spacing.base,
    },
    themeOption: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.base,
      minHeight: 46,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    themeOptionActive: {
      borderColor: colors.primary,
      backgroundColor: colors.metricBg1,
    },
    themeOptionText: {
      ...typography.labelBold,
      color: colors.onSurfaceVariant,
      fontSize: 13,
    },
    themeOptionTextActive: {
      color: colors.metricText1,
    },
    infoNoteBox: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.base,
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.lg,
      padding: spacing.sm,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    infoNoteText: {
      ...typography.metadata,
      color: colors.onSurfaceVariant,
      flex: 1,
      lineHeight: 16,
    },
    saveBtn: { marginTop: spacing.xs },
    footnote: {
      ...typography.metadata,
      textAlign: 'center',
      color: colors.onSurfaceVariant,
      fontSize: 12,
    },
    successRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginVertical: spacing.xs,
    },
    successDesc: { ...typography.bodyMd, color: colors.onSurface, flex: 1 },
    modalOkBtn: { marginTop: spacing.md },
    currencyOption: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      minHeight: 54,
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
      borderRadius: borderRadius.lg,
      marginBottom: spacing.base,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    currencyOptionActive: {
      backgroundColor: colors.metricBg1,
      borderColor: colors.primary,
    },
    currencyOptionBody: { flex: 1 },
    currencyOptionText: {
      ...typography.bodyMd,
      color: colors.onSurface,
      fontFamily: fonts.interMedium,
    },
    currencyOptionTextActive: { color: colors.metricText1, fontFamily: fonts.interBold },
    currencyOptionDesc: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 11 },
  });
