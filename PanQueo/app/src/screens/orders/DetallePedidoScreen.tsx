import { useState, useMemo } from 'react';
import {
  ActivityIndicator,
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Linking,
} from 'react-native';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  pagoPedidoSchema,
  cancelarPedidoSchema,
  type PagoPedidoInput,
  type CancelarPedidoInput,
} from '@panqueo/shared';
import {
  ReceiptText,
  ChefHat,
  Package,
  Truck,
  ArrowLeft,
  XCircle,
  Check,
  RefreshCw,
  CheckCheck,
  CheckCircle2,
  MessageCircle,
  FileText,
  User,
  Phone,
  Banknote,
  Plus,
  Wheat,
  AlertTriangle,
  CheckSquare,
  Square,
} from 'lucide-react-native';
import { ScreenWrapper } from '../../components/navigation/ScreenWrapper';
import { Card, Badge, Button, Loading, ErrorMessage, FormInput, Icon, Sheet, useToast } from '../../components/ui';
import type { LucideIcon } from '../../components/ui';
import { CenterModal } from '../../components/ui/Modal';
import { fonts, typography, spacing, borderRadius, shadows, tabularNums } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';
import {
  usePedidoById,
  usePedidoPagos,
  useCambiarEstadoPedidoMutation,
  useRegistrarPagoPedidoMutation,
  useCancelarPedidoMutation,
} from '../../lib/hooks/usePedidos';
import { useCurrency } from '../../lib/currency';
import { useAuth } from '../../auth';
import { sharePedidoReceiptPdf } from '../../lib/pdf/orderPdf';

type ThemeColors = ReturnType<typeof useTheme>['colors'];

type MonedaPago = 'USD' | 'Bs' | 'EUR';

interface ScreenProps {
  navigation: any;
  route?: {
    params?: {
      pedidoId?: number | string;
    };
  };
}

interface ClienteDetalle {
  nombre?: string;
  apellido?: string;
  cedula?: string;
  telefono?: string;
}

interface DetalleRecetaItem {
  id_detalle?: number;
  id_receta?: number;
  cantidad?: number | string;
  precio_unitario?: number | string;
  Receta?: { nombre_receta?: string } | null;
}

interface PedidoDetalle {
  id_pedido: number;
  estado_entrega: string;
  estado_pago?: string | null;
  fecha_entrega?: string | null;
  costo_total?: number | string | null;
  monto_abonado?: number | string | null;
  es_delivery?: boolean;
  direccion_delivery?: string | null;
  observaciones?: string | null;
  motivo_cancelacion?: string | null;
  Cliente?: ClienteDetalle | null;
  DetallePedidos?: DetalleRecetaItem[];
}

interface PagoPedidoItem {
  id_pago?: number;
  metodo_pago?: string;
  moneda?: string;
  fecha_pago?: string | null;
  referencia?: string | null;
  observaciones?: string | null;
  monto_original?: number | string;
  monto_usd?: number | string;
  Usuario?: { nombre?: string } | null;
}

interface PagosPedidoResponse {
  pagos?: PagoPedidoItem[];
  total_abonado_usd?: number | string;
  saldo_pendiente_usd?: number | string;
}

interface StockErrorInfo {
  nombre: string | null;
  requerido: string | null;
  disponible: string | null;
  raw: string;
}

const toNum = (v: unknown): number => parseFloat(String(v ?? 0)) || 0;

const getErrorMessage = (err: unknown, fallback: string): string =>
  (err as { message?: string } | null)?.message || fallback;

const SEGUIMIENTO_ENTREGA = ['Por Preparar', 'En Cocina', 'Listo', 'Entregado'] as const;
const STEP_ICONS: Record<string, LucideIcon> = {
  'Por Preparar': ReceiptText,
  'En Cocina': ChefHat,
  Listo: Package,
  Entregado: Truck,
};
const MONEDAS: MonedaPago[] = ['USD', 'Bs', 'EUR'];
const METODOS_PAGO = [
  'Pago Movil',
  'Zelle',
  'Efectivo USD',
  'Efectivo Bs',
  'Punto de Venta',
  'Transferencia',
] as const;

const normalizarTelefonoVE = (raw: unknown): string => {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0') && digits.length === 11) return `58${digits.slice(1)}`;
  if (digits.startsWith('4') && digits.length === 10) return `58${digits}`;
  if (digits.startsWith('58') && digits.length >= 12) return digits;
  return digits.length >= 10 ? digits : '';
};

const formatMontoMoneda = (monto: unknown, moneda: string): string => {
  const n = toNum(monto);
  if (moneda === 'Bs') return `Bs ${n.toFixed(2)}`;
  if (moneda === 'EUR') return `€${n.toFixed(2)}`;
  return `$${n.toFixed(2)}`;
};

export const DetallePedidoScreen = ({ route, navigation }: ScreenProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { showToast } = useToast();

  const pedidoId = route?.params?.pedidoId;
  const { data: rawPedido, loading, error, refetch } = usePedidoById(pedidoId);
  const { data: rawPagosData, loading: loadingPagos, refetch: refetchPagos } = usePedidoPagos(pedidoId);
  const cambiarEstadoMutation = useCambiarEstadoPedidoMutation();
  const registrarPagoMutation = useRegistrarPagoPedidoMutation();
  const cancelarPedidoMutation = useCancelarPedidoMutation();
  const { formatDual, tasa, tasaTrabajo } = useCurrency();
  const { user } = useAuth();

  const [saving, setSaving] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [stockError, setStockError] = useState<StockErrorInfo | null>(null);

  const [showAbonoModal, setShowAbonoModal] = useState(false);
  const abonoForm = useForm<PagoPedidoInput>({
    resolver: zodResolver(pagoPedidoSchema) as Resolver<PagoPedidoInput>,
    defaultValues: {
      monto: 0,
      moneda: 'USD',
      metodo_pago: 'Pago Movil',
      referencia: '',
      observaciones: '',
    },
  });
  const abonoMoneda = (abonoForm.watch('moneda') || 'USD') as MonedaPago;
  const abonoMetodo = abonoForm.watch('metodo_pago') || 'Pago Movil';

  const [showCancelarModal, setShowCancelarModal] = useState(false);
  const cancelForm = useForm<CancelarPedidoInput>({
    resolver: zodResolver(cancelarPedidoSchema) as Resolver<CancelarPedidoInput>,
    defaultValues: {
      motivo: '',
      reintegrar_inventario: true,
    },
  });
  const reintegrarInv = Boolean(cancelForm.watch('reintegrar_inventario'));

  const pedido = rawPedido as PedidoDetalle | null;
  const pagosData = (rawPagosData || {}) as PagosPedidoResponse;

  if (!pedidoId) {
    return (
      <ScreenWrapper>
        <View style={styles.earlyHeader}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel="Volver"
          >
            <Icon icon={ArrowLeft} size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.orderId}>Detalle de Pedido</Text>
        </View>
        <Text style={styles.emptyText}>Selecciona un pedido para ver el detalle</Text>
      </ScreenWrapper>
    );
  }

  if (loading) {
    return (
      <ScreenWrapper>
        <Loading />
      </ScreenWrapper>
    );
  }

  if (error || !pedido) {
    return (
      <ScreenWrapper>
        <View style={styles.earlyHeader}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel="Volver"
          >
            <Icon icon={ArrowLeft} size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.orderId}>Detalle de Pedido</Text>
        </View>
        <ErrorMessage message={error || 'Pedido no encontrado'} />
      </ScreenWrapper>
    );
  }

  const detalles = Array.isArray(pedido.DetallePedidos) ? pedido.DetallePedidos : [];
  const pagos = Array.isArray(pagosData.pagos) ? pagosData.pagos : [];
  const total = toNum(pedido.costo_total);
  const abonado =
    pagos.length > 0 && pagosData.total_abonado_usd !== undefined
      ? toNum(pagosData.total_abonado_usd)
      : toNum(pedido.monto_abonado);
  const balance =
    pagos.length > 0 && pagosData.saldo_pendiente_usd !== undefined
      ? Math.max(0, toNum(pagosData.saldo_pendiente_usd))
      : Math.max(0, total - abonado);
  const esPagado = pedido.estado_pago === 'Pagado';
  const esCancelado = pedido.estado_entrega === 'Cancelado';
  const pagoPct =
    total > 0
      ? Math.min(100, Math.max(0, Math.round((abonado / total) * 100)))
      : esPagado
        ? 100
        : 0;

  const rolUsuario = String(user?.rol || '').toLowerCase();
  const esAdminODev = rolUsuario === 'admin' || rolUsuario === 'desarrollador';
  const puedeCobrarPedido =
    esAdminODev || rolUsuario === 'vendedor' || !rolUsuario;
  const puedeCancelar =
    esAdminODev && pedido.estado_entrega !== 'Entregado' && !esCancelado;
  const puedeReintegrar =
    pedido.estado_entrega === 'En Cocina' || pedido.estado_entrega === 'Listo';

  const canAdvanceState = (actual: string, next: string | null): boolean => {
    if (!next) return false;
    if (esAdminODev || !rolUsuario) return true;
    if (rolUsuario === 'cocinero') {
      return (
        (actual === 'Por Preparar' && next === 'En Cocina') ||
        (actual === 'En Cocina' && next === 'Listo')
      );
    }
    if (rolUsuario === 'vendedor') {
      return actual === 'Listo' && next === 'Entregado';
    }
    return false;
  };

  const idx = SEGUIMIENTO_ENTREGA.indexOf(
    pedido.estado_entrega as (typeof SEGUIMIENTO_ENTREGA)[number],
  );
  const nextEstado =
    !esCancelado && idx >= 0 && idx < SEGUIMIENTO_ENTREGA.length - 1
      ? SEGUIMIENTO_ENTREGA[idx + 1]
      : null;

  const parseStockError = (message: string): StockErrorInfo => {
    const match =
      /Stock insuficiente para ([^.]+)\.\s*Requerido: ([\d.]+), Disponible: ([\d.]+)/.exec(
        message || '',
      );
    if (!match) return { nombre: null, requerido: null, disponible: null, raw: message };
    return { nombre: match[1].trim(), requerido: match[2], disponible: match[3], raw: message };
  };

  const handlePasarEstado = async (targetEstado: string) => {
    setSaving(true);
    try {
      const result = await cambiarEstadoMutation.mutateAsync({
        pedidoId,
        payload: { estado_entrega: targetEstado },
      });
      if (result?.queuedOffline) {
        showToast(
          `Sin conexión: cambio a "${targetEstado}" guardado en cola offline.`,
          'info',
        );
      } else {
        await refetch();
        showToast(
          targetEstado === 'En Cocina'
            ? 'Pedido en cocina. Inventario descontado con FIFO/FEFO.'
            : `Pedido avanzado a "${targetEstado}".`,
          'success',
        );
      }
    } catch (err) {
      const message = getErrorMessage(err, 'Error al actualizar el estado');
      if (message.includes('Stock insuficiente')) {
        setStockError(parseStockError(message));
      } else {
        showToast(message, 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleMarcarPagado = async () => {
    setSaving(true);
    try {
      const result = await cambiarEstadoMutation.mutateAsync({
        pedidoId,
        payload: {
          estado_pago: 'Pagado',
          monto_abonado: total,
        },
      });
      if (result?.queuedOffline) {
        showToast(
          'Sin conexión: estado Pagado guardado en cola offline para sincronizar.',
          'info',
        );
      } else {
        await Promise.all([refetch(), refetchPagos()]);
        showToast('Pedido marcado como totalmente Pagado.', 'success');
      }
    } catch (err) {
      showToast(getErrorMessage(err, 'No se pudo actualizar el pago'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const abrirModalAbono = () => {
    abonoForm.reset({
      monto: balance > 0 ? Number(balance.toFixed(2)) : 0,
      moneda: 'USD',
      metodo_pago: 'Pago Movil',
      referencia: '',
      observaciones: '',
    });
    setShowAbonoModal(true);
  };

  const handleRegistrarAbono = abonoForm.handleSubmit(async (data) => {
    setSaving(true);
    try {
      const montoNum = Number(data.monto);
      const monedaPago = (data.moneda as MonedaPago) || 'USD';
      const result = await registrarPagoMutation.mutateAsync({
        pedidoId,
        payload: {
          monto: montoNum,
          moneda: monedaPago,
          metodo_pago: data.metodo_pago,
          referencia: data.referencia?.trim() || undefined,
          observaciones: data.observaciones?.trim() || undefined,
        },
      });
      setShowAbonoModal(false);
      if (result?.queuedOffline) {
        showToast(
          `Sin conexión: abono de ${formatMontoMoneda(montoNum, monedaPago)} guardado en cola offline.`,
          'info',
        );
      } else {
        await Promise.all([refetch(), refetchPagos()]);
        showToast(
          `Abono registrado: ${formatMontoMoneda(montoNum, monedaPago)} (${data.metodo_pago}).`,
          'success',
        );
      }
    } catch (err) {
      showToast(getErrorMessage(err, 'Error al guardar el pago'), 'error');
    } finally {
      setSaving(false);
    }
  });

  const handleReciboPdf = async () => {
    setExportingPdf(true);
    try {
      const nombreCliente = `${pedido.Cliente?.nombre || 'Cliente General'} ${pedido.Cliente?.apellido || ''}`.trim();
      const pedidoParaPdf = {
        ...pedido,
        total_venta: total,
        monto_abonado: abonado,
        Cliente: pedido.Cliente
          ? { ...pedido.Cliente, nombre: nombreCliente }
          : { nombre: nombreCliente },
      };
      const pagosParaPdf = pagos.map((p) => ({
        ...p,
        monto: p.monto_original ?? p.monto_usd,
      }));
      await sharePedidoReceiptPdf(pedidoParaPdf, pagosParaPdf, tasaTrabajo ?? tasa);
    } catch (err) {
      showToast(getErrorMessage(err, 'No se pudo generar el recibo PDF'), 'error');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleReciboWhatsApp = async () => {
    const clienteNombre = `${pedido.Cliente?.nombre || 'Cliente General'} ${pedido.Cliente?.apellido || ''}`.trim();
    const fechaEnt = pedido.fecha_entrega ? String(pedido.fecha_entrega).slice(0, 10) : 'Por definir';
    const lineasItems = detalles.map((d) => {
      const cant = toNum(d.cantidad);
      const precioU = toNum(d.precio_unitario);
      const nom = d.Receta?.nombre_receta || `Receta #${d.id_receta}`;
      return `- ${cant}x ${nom}: ${formatDual(cant * precioU)}`;
    });

    const lineas = [
      `*PanQueo - Recibo de Pedido #${pedido.id_pedido}*`,
      `Cliente: ${clienteNombre}`,
      `Entrega: ${fechaEnt}`,
      `Estado: ${pedido.estado_entrega || 'Pendiente'}`,
      '',
      '*Detalle:*',
      ...(lineasItems.length ? lineasItems : ['- Sin items registrados']),
      '',
      `Total: ${formatDual(total)}`,
      `Abonado: ${formatDual(abonado)}`,
      `Saldo pendiente: ${formatDual(balance)}`,
    ];

    if (pagos.length > 0) {
      lineas.push('', '*Abonos registrados:*');
      pagos.forEach((p) => {
        const ref = p.referencia ? ` · Ref: ${p.referencia}` : '';
        lineas.push(`- ${formatMontoMoneda(p.monto_original, p.moneda || 'USD')} (${p.metodo_pago}${ref})`);
      });
    }

    const phone = normalizarTelefonoVE(pedido.Cliente?.telefono);
    const encoded = encodeURIComponent(lineas.join('\n'));
    const url = phone
      ? `https://wa.me/${phone}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;

    try {
      await Linking.openURL(url);
    } catch {
      showToast('No se pudo abrir WhatsApp en este dispositivo.', 'error');
    }
  };

  const abrirModalCancelar = () => {
    cancelForm.reset({
      motivo: '',
      reintegrar_inventario: puedeReintegrar,
    });
    setShowCancelarModal(true);
  };

  const handleCancelarPedido = cancelForm.handleSubmit(async (data) => {
    const motivoLimpio = (data.motivo || '').trim();
    if (!motivoLimpio) {
      showToast('Indica el motivo de la cancelación.', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await cancelarPedidoMutation.mutateAsync({
        pedidoId,
        payload: {
          reintegrar_inventario: puedeReintegrar ? Boolean(data.reintegrar_inventario) : false,
          motivo: motivoLimpio,
        },
      });
      const payload = (res?.data?.data || res?.data || {}) as {
        reintegrado?: boolean;
        lotes_afectados?: number;
      };
      setShowCancelarModal(false);
      await Promise.all([refetch(), refetchPagos()]);
      showToast(
        payload.reintegrado
          ? `Pedido cancelado y stock reintegrado (${payload.lotes_afectados ?? 0} lotes).`
          : 'El pedido ha sido cancelado correctamente.',
        'success',
      );
    } catch (err) {
      showToast(getErrorMessage(err, 'Error al cancelar el pedido'), 'error');
    } finally {
      setSaving(false);
    }
  });

  return (
    <ScreenWrapper>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        {/* Encabezado */}
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel="Volver"
          >
            <Icon icon={ArrowLeft} size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.orderId}>Pedido #{pedido.id_pedido}</Text>
            <Text style={styles.orderDates}>
              Entrega: {pedido.fecha_entrega ? String(pedido.fecha_entrega).slice(0, 10) : '—'}
            </Text>
          </View>
          <Badge
            label={pedido.estado_entrega}
            variant={
              esCancelado
                ? 'critical'
                : pedido.estado_entrega === 'Entregado'
                  ? 'entregado'
                  : pedido.estado_entrega === 'Listo'
                    ? 'listo'
                    : pedido.estado_entrega === 'En Cocina'
                      ? 'enCocina'
                      : 'pendiente'
            }
            dot
          />
        </View>

        {/* Stepper 4 pasos o banner Cancelado */}
        {esCancelado ? (
          <View style={styles.cancelledBanner}>
            <Icon icon={XCircle} size={22} color={colors.onErrorContainer} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cancelledTitle}>Pedido Cancelado</Text>
              <Text style={styles.cancelledSub}>
                {pedido.motivo_cancelacion ||
                  'Este pedido fue cancelado y no continúa en producción.'}
              </Text>
            </View>
          </View>
        ) : (
          <Card style={styles.stepperCard}>
            <View
              style={styles.stepperRow}
              accessible
              accessibilityLabel={`Progreso del pedido: ${pedido.estado_entrega || 'Por Preparar'}, paso ${Math.max(1, idx + 1)} de ${SEGUIMIENTO_ENTREGA.length}`}
            >
              {SEGUIMIENTO_ENTREGA.map((step, stepIdx) => {
                const isReached = idx >= stepIdx;
                const isDone =
                  idx > stepIdx ||
                  (idx === SEGUIMIENTO_ENTREGA.length - 1 && stepIdx === idx);
                const isCurrent = idx === stepIdx && !isDone;
                const lineDone = idx > stepIdx;
                return (
                  <View key={step} style={styles.stepItem}>
                    <View style={styles.stepTopRow}>
                      {stepIdx > 0 ? (
                        <View
                          style={[
                            styles.stepConnector,
                            idx >= stepIdx ? styles.stepConnectorActive : styles.stepConnectorIdle,
                          ]}
                        />
                      ) : (
                        <View style={styles.stepConnectorSpacer} />
                      )}
                      <View
                        style={[
                          styles.stepCircle,
                          isDone && styles.stepCircleDone,
                          isCurrent && styles.stepCircleCurrent,
                          !isReached && styles.stepCircleIdle,
                        ]}
                      >
                        <Icon
                          icon={isDone ? Check : STEP_ICONS[step]}
                          size={15}
                          color={
                            isDone
                              ? colors.onTertiary
                              : isCurrent
                                ? colors.onPrimaryContainer
                                : colors.onSurfaceVariant
                          }
                        />
                      </View>
                      {stepIdx < SEGUIMIENTO_ENTREGA.length - 1 ? (
                        <View
                          style={[
                            styles.stepConnector,
                            lineDone ? styles.stepConnectorActive : styles.stepConnectorIdle,
                          ]}
                        />
                      ) : (
                        <View style={styles.stepConnectorSpacer} />
                      )}
                    </View>
                    <Text
                      style={[
                        styles.stepLabel,
                        isDone && styles.stepLabelDone,
                        isCurrent && styles.stepLabelCurrent,
                      ]}
                      numberOfLines={2}
                    >
                      {step}
                    </Text>
                  </View>
                );
              })}
            </View>
          </Card>
        )}

        {/* Botones de acción rápida operativos */}
        <View style={styles.actionButtonsRow}>
          {nextEstado && canAdvanceState(pedido.estado_entrega, nextEstado) ? (
            <TouchableOpacity
              style={[styles.quickActionBtn, styles.quickActionNext, saving && { opacity: 0.6 }]}
              onPress={() => handlePasarEstado(nextEstado)}
              disabled={saving}
              activeOpacity={0.7}
            >
              <Icon icon={RefreshCw} size={18} color={colors.onPrimaryContainer} />
              <Text style={styles.quickActionNextText}>Pasar a {nextEstado}</Text>
            </TouchableOpacity>
          ) : null}

          {!esCancelado && !esPagado && puedeCobrarPedido ? (
            <TouchableOpacity
              style={[styles.quickActionBtn, styles.quickActionPay, saving && { opacity: 0.6 }]}
              onPress={handleMarcarPagado}
              disabled={saving}
              activeOpacity={0.7}
            >
              <Icon icon={CheckCheck} size={18} color={colors.onTertiary} />
              <Text style={styles.quickActionPayText}>Marcar Pagado</Text>
            </TouchableOpacity>
          ) : !esCancelado && esPagado ? (
            <View style={styles.paidBadgeBox}>
              <Icon icon={CheckCircle2} size={17} color={colors.tertiary} />
              <Text style={styles.paidBadgeText}>Totalmente Pagado</Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={[styles.quickActionBtn, styles.quickActionWa]}
            onPress={handleReciboWhatsApp}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Enviar recibo por WhatsApp"
          >
            <Icon icon={MessageCircle} size={18} color={colors.tertiary} />
            <Text style={styles.quickActionWaText}>Recibo WhatsApp</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.quickActionBtn, styles.quickActionPdf, exportingPdf && { opacity: 0.6 }]}
            onPress={handleReciboPdf}
            disabled={exportingPdf}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Generar Recibo PDF"
          >
            {exportingPdf ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Icon icon={FileText} size={18} color={colors.primary} />
            )}
            <Text style={styles.quickActionPdfText}>Recibo PDF</Text>
          </TouchableOpacity>

          {puedeCancelar ? (
            <TouchableOpacity
              style={[styles.quickActionBtn, styles.quickActionCancel, saving && { opacity: 0.6 }]}
              onPress={abrirModalCancelar}
              disabled={saving}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Cancelar Pedido"
            >
              <Icon icon={XCircle} size={18} color={colors.onErrorContainer} />
              <Text style={styles.quickActionCancelText}>Cancelar Pedido</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Tarjeta de Cliente */}
        <Card style={styles.card}>
          <View style={styles.cardHeader}>
            <Icon icon={User} size={18} color={colors.primary} />
            <Text style={styles.cardTitle}>Información del Cliente</Text>
          </View>
          <View style={styles.clientDetailRow}>
            <Text style={styles.clientName}>
              {pedido.Cliente?.nombre || 'Cliente General'} {pedido.Cliente?.apellido || ''}
            </Text>
            {pedido.Cliente?.cedula ? (
              <Text style={styles.clientMeta}>CI: {pedido.Cliente.cedula}</Text>
            ) : null}
            {pedido.Cliente?.telefono ? (
              <View style={styles.phoneRow}>
                <Icon icon={Phone} size={14} color={colors.primary} />
                <Text style={styles.clientMeta}>{pedido.Cliente.telefono}</Text>
              </View>
            ) : null}
            {pedido.es_delivery ? (
              <View style={styles.deliveryBadge}>
                <Icon icon={Truck} size={16} color={colors.primary} />
                <Text style={styles.deliveryText}>
                  Delivery: {pedido.direccion_delivery || 'Dirección indicada al cliente'}
                </Text>
              </View>
            ) : null}
          </View>
        </Card>

        {/* Balance de Pago */}
        <Card style={styles.card}>
          <View style={styles.cardHeader}>
            <Icon icon={Banknote} size={18} color={colors.primary} />
            <Text style={styles.cardTitle}>Balance de Pago</Text>
          </View>
          <View style={styles.paymentGrid}>
            <View style={styles.paymentRow}>
              <Text style={styles.paymentLabel}>Estado de pago:</Text>
              <Badge
                label={pedido.estado_pago || 'Pendiente'}
                variant={
                  esPagado ? 'success' : pedido.estado_pago === 'Abonado' ? 'enCocina' : 'warning'
                }
              />
            </View>
            <View style={styles.payProgressBox}>
              <View style={styles.payProgressHead}>
                <Text style={styles.payProgressLabel}>Avance de pago</Text>
                <Text
                  style={[
                    styles.payProgressPct,
                    { color: pagoPct >= 100 ? colors.tertiary : colors.primary },
                  ]}
                >
                  {pagoPct}%
                </Text>
              </View>
              <View style={styles.payBarBg}>
                <View
                  style={[
                    styles.payBarFill,
                    {
                      width: `${pagoPct}%` as `${number}%`,
                      backgroundColor: esCancelado
                        ? colors.outline
                        : pagoPct >= 100
                          ? colors.tertiary
                          : colors.primaryContainer,
                    },
                  ]}
                />
              </View>
              <Text style={styles.payProgressCaption}>
                {formatDual(abonado)} de {formatDual(total)}
              </Text>
            </View>
            <View style={styles.paymentRow}>
              <Text style={styles.paymentLabel}>Monto total:</Text>
              <Text style={styles.paymentValueBold}>{formatDual(total)}</Text>
            </View>
            <View style={styles.paymentRow}>
              <Text style={styles.paymentLabel}>Abonado a la fecha:</Text>
              <Text style={styles.paymentValue}>{formatDual(abonado)}</Text>
            </View>
            <View style={[styles.paymentRow, styles.balanceRow]}>
              <Text style={styles.balanceLabel}>Saldo por cobrar:</Text>
              <Text
                style={[
                  styles.balanceValue,
                  balance > 0.005 ? { color: colors.error } : { color: colors.tertiary },
                ]}
              >
                {formatDual(balance)}
              </Text>
            </View>
          </View>
        </Card>

        {/* Historial de Abonos Multimoneda */}
        <Card style={styles.card}>
          <View style={styles.abonosHeader}>
            <View style={styles.abonosTitleRow}>
              <Icon icon={ReceiptText} size={18} color={colors.primary} />
              <Text style={styles.cardTitle}>Historial de Abonos ({pagos.length})</Text>
            </View>
            {!esPagado && !esCancelado && puedeCobrarPedido ? (
              <TouchableOpacity
                style={styles.addAbonoBtn}
                onPress={abrirModalAbono}
                disabled={saving}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Registrar Abono"
              >
                <Icon icon={Plus} size={16} color={colors.onPrimaryContainer} />
                <Text style={styles.addAbonoBtnText}>Registrar Abono</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {loadingPagos ? (
            <Text style={styles.abonoEmptyText}>Cargando pagos...</Text>
          ) : pagos.length === 0 ? (
            <Text style={styles.abonoEmptyText}>No hay abonos registrados para este pedido.</Text>
          ) : (
            pagos.map((p, i) => (
              <View
                key={p.id_pago || i}
                style={[styles.abonoRow, i < pagos.length - 1 && styles.abonoRowBorder]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.abonoMethod}>
                    {p.metodo_pago || 'Pago'} · {p.moneda || 'USD'}
                  </Text>
                  <Text style={styles.abonoMeta}>
                    {String(p.fecha_pago || '').slice(0, 10) || '—'}
                    {p.referencia ? ` · Ref: ${p.referencia}` : ''}
                    {p.Usuario?.nombre ? ` · ${p.Usuario.nombre}` : ''}
                  </Text>
                  {p.observaciones ? (
                    <Text style={styles.abonoObs}>{p.observaciones}</Text>
                  ) : null}
                </View>
                <View style={styles.abonoAmounts}>
                  <Text style={styles.abonoOrig}>
                    {formatMontoMoneda(p.monto_original ?? p.monto_usd, p.moneda || 'USD')}
                  </Text>
                  {p.moneda && p.moneda !== 'USD' ? (
                    <Text style={styles.abonoUsd}>
                      ≈ ${toNum(p.monto_usd).toFixed(2)}
                    </Text>
                  ) : null}
                </View>
              </View>
            ))
          )}
        </Card>

        {/* Recetas del Pedido */}
        <Card style={styles.card}>
          <View style={styles.cardHeader}>
            <Icon icon={Wheat} size={18} color={colors.primary} />
            <Text style={styles.cardTitle}>Recetas Solicitadas ({detalles.length})</Text>
          </View>

          {detalles.map((d, i) => {
            const precioU = toNum(d.precio_unitario);
            const cant = toNum(d.cantidad);
            const subtotal = precioU * cant;
            return (
              <View key={d.id_detalle || i} style={styles.recipeRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.recipeName}>
                    {d.Receta?.nombre_receta || `Receta #${d.id_receta}`}
                  </Text>
                  <Text style={styles.recipePriceSub}>
                    {cant} porciones × {formatDual(precioU)}
                  </Text>
                </View>
                <Text style={styles.recipeSubtotal}>{formatDual(subtotal)}</Text>
              </View>
            );
          })}

          <View style={styles.totalOrderBox}>
            <Text style={styles.totalOrderLabel}>Total del Pedido</Text>
            <Text style={styles.totalOrderVal}>{formatDual(total)}</Text>
          </View>
        </Card>

        {pedido.observaciones ? (
          <View style={styles.notesBox}>
            <Text style={styles.notesTitle}>Observaciones</Text>
            <Text style={styles.notesText}>{pedido.observaciones}</Text>
          </View>
        ) : null}
      </ScrollView>

      {/* Modal de Error de Stock en FIFO */}
      <CenterModal
        visible={!!stockError}
        onClose={() => setStockError(null)}
        title="Stock Insuficiente (FIFO)"
      >
        <View style={styles.stockErrorRow}>
          <Icon icon={AlertTriangle} size={24} color={colors.error} />
          <Text style={styles.stockErrorDesc}>
            {stockError?.nombre
              ? `No es posible pasar a "En Cocina" porque falta stock del ingrediente:\n\n• ${stockError.nombre}\nRequerido: ${stockError.requerido}\nDisponible: ${stockError.disponible}`
              : stockError?.raw || 'Stock insuficiente para procesar la receta por FIFO.'}
          </Text>
        </View>
        <Button
          title="Entendido"
          variant="primary"
          onPress={() => setStockError(null)}
          style={{ marginTop: spacing.md }}
        />
      </CenterModal>

      {/* Sheet: Registrar Abono Multi-moneda */}
      <Sheet
        visible={showAbonoModal}
        onClose={() => !saving && setShowAbonoModal(false)}
        title="Registrar Abono"
        scrollable
      >
        <View>
          <FormInput
            control={abonoForm.control}
            name="monto"
            label={`Monto (${abonoMoneda})`}
            placeholder="0.00"
            keyboardType="decimal-pad"
          />

          <Text style={styles.sheetLabel}>Moneda</Text>
          <View style={styles.chipsRow}>
            {MONEDAS.map((m) => {
              const active = abonoMoneda === m;
              return (
                <TouchableOpacity
                  key={m}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => abonoForm.setValue('moneda', m)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{m}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.sheetLabel}>Método de Pago</Text>
          <View style={styles.chipsRow}>
            {METODOS_PAGO.map((met) => {
              const active = abonoMetodo === met;
              return (
                <TouchableOpacity
                  key={met}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => abonoForm.setValue('metodo_pago', met)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{met}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <FormInput
            control={abonoForm.control}
            name="referencia"
            label="Referencia (opcional)"
            placeholder="Ej. 00123456"
          />

          <FormInput
            control={abonoForm.control}
            name="observaciones"
            label="Observaciones (opcional)"
            placeholder="Nota del pago..."
          />

          <View style={styles.sheetActions}>
            <Button
              title="Cancelar"
              variant="outline"
              onPress={() => setShowAbonoModal(false)}
              disabled={saving}
              style={{ flex: 1 }}
            />
            <Button
              title="Guardar Abono"
              variant="primary"
              onPress={handleRegistrarAbono}
              loading={saving}
              disabled={saving}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </Sheet>

      {/* Sheet: Cancelar Pedido */}
      <Sheet
        visible={showCancelarModal}
        onClose={() => !saving && setShowCancelarModal(false)}
        title={`Cancelar Pedido #${pedido.id_pedido}`}
        scrollable
      >
        <View>
          <FormInput
            control={cancelForm.control}
            name="motivo"
            label="Motivo de cancelación"
            placeholder="Ej. Cliente reprogramó entrega..."
            multiline
            autoCapitalize="sentences"
          />

          {puedeReintegrar ? (
            <TouchableOpacity
              style={styles.checkRow}
              onPress={() => cancelForm.setValue('reintegrar_inventario', !reintegrarInv)}
              activeOpacity={0.7}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: reintegrarInv }}
            >
              <Icon
                icon={reintegrarInv ? CheckSquare : Square}
                size={24}
                color={reintegrarInv ? colors.primary : colors.outline}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.checkTitle}>Reintegrar inventario (reversa FIFO)</Text>
                <Text style={styles.checkSub}>
                  Devuelve a los lotes los ingredientes descontados al pasar a cocina.
                </Text>
              </View>
            </TouchableOpacity>
          ) : null}

          <View style={styles.sheetActions}>
            <Button
              title="Volver"
              variant="outline"
              onPress={() => setShowCancelarModal(false)}
              disabled={saving}
              style={{ flex: 1 }}
            />
            <TouchableOpacity
              style={[styles.confirmCancelBtn, saving && { opacity: 0.6 }]}
              onPress={handleCancelarPedido}
              disabled={saving}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Confirmar Cancelación"
            >
              <Text style={styles.confirmCancelText}>
                {saving ? 'Cancelando...' : 'Confirmar Cancelación'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Sheet>
    </ScreenWrapper>
  );
};

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1 },
    content: { padding: spacing.gutter, paddingBottom: 48, gap: spacing.sm },
    emptyText: {
      ...typography.bodySm,
      textAlign: 'center',
      padding: spacing.xl,
      color: colors.onSurfaceVariant,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      marginBottom: 2,
      paddingTop: 4,
    },
    backBtn: {
      width: 44,
      height: 44,
      justifyContent: 'center',
      alignItems: 'flex-start',
    },
    orderId: { ...typography.headlineMd, ...tabularNums, fontSize: 20, color: colors.onSurface },
    orderDates: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 12,
    },
    cancelledBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      backgroundColor: colors.errorContainer,
      borderWidth: 1,
      borderColor: colors.metricBorder2,
      padding: spacing.md,
      borderRadius: borderRadius.xl,
    },
    cancelledTitle: {
      ...typography.labelBold,
      color: colors.onErrorContainer,
      fontSize: 14,
    },
    cancelledSub: {
      ...typography.metadata,
      color: colors.onErrorContainer,
      fontSize: 12,
      marginTop: 2,
    },
    stepperCard: {
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.sm,
      borderRadius: borderRadius.xl,
    },
    stepperRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
    },
    stepItem: {
      flex: 1,
      alignItems: 'center',
      gap: 6,
    },
    stepTopRow: {
      flexDirection: 'row',
      alignItems: 'center',
      width: '100%',
    },
    stepConnector: {
      flex: 1,
      height: 2,
    },
    stepConnectorSpacer: { flex: 1 },
    stepConnectorActive: { backgroundColor: colors.tertiary },
    stepConnectorIdle: { backgroundColor: colors.outlineVariant },
    stepCircle: {
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1.5,
    },
    stepCircleDone: {
      backgroundColor: colors.tertiary,
      borderColor: colors.tertiary,
    },
    stepCircleCurrent: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primary,
    },
    stepCircleIdle: {
      backgroundColor: colors.surfaceContainerHigh,
      borderColor: colors.outlineVariant,
    },
    stepLabel: {
      ...typography.metadata,
      fontFamily: fonts.interMedium,
      color: colors.onSurfaceVariant,
      fontSize: 10.5,
      lineHeight: 13,
      textAlign: 'center',
      paddingHorizontal: 2,
    },
    stepLabelDone: {
      fontFamily: fonts.interSemiBold,
      color: colors.tertiary,
    },
    stepLabelCurrent: {
      fontFamily: fonts.interBold,
      color: colors.primary,
    },
    actionButtonsRow: {
      flexDirection: 'row',
      gap: 8,
      marginVertical: 2,
      flexWrap: 'wrap',
    },
    quickActionBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      minHeight: 44,
      borderRadius: borderRadius.lg,
      paddingHorizontal: spacing.md,
      flex: 1,
      minWidth: 148,
      ...(isDark ? {} : shadows.sm),
    },
    quickActionNext: {
      backgroundColor: colors.primaryContainer,
    },
    quickActionNextText: {
      ...typography.buttonText,
      color: colors.onPrimaryContainer,
      fontSize: 13,
    },
    quickActionPay: {
      backgroundColor: colors.tertiary,
    },
    quickActionPayText: {
      ...typography.buttonText,
      color: colors.onTertiary,
      fontSize: 13,
    },
    paidBadgeBox: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      minHeight: 44,
      backgroundColor: colors.metricBg4,
      borderWidth: 1,
      borderColor: colors.metricBorder4,
      paddingHorizontal: 14,
      borderRadius: borderRadius.lg,
    },
    paidBadgeText: {
      ...typography.labelBold,
      color: colors.metricText4,
      fontSize: 12.5,
    },
    quickActionWa: {
      backgroundColor: colors.surfaceContainerLowest,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    quickActionWaText: {
      ...typography.buttonText,
      color: colors.tertiary,
      fontSize: 13,
    },
    quickActionPdf: {
      backgroundColor: colors.surfaceContainerLowest,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    quickActionPdfText: {
      ...typography.buttonText,
      color: colors.primary,
      fontSize: 13,
    },
    quickActionCancel: {
      backgroundColor: colors.errorContainer,
      borderWidth: 1,
      borderColor: colors.metricBorder2,
    },
    quickActionCancelText: {
      ...typography.buttonText,
      color: colors.onErrorContainer,
      fontSize: 13,
    },
    card: {
      padding: spacing.md,
      gap: 8,
      borderRadius: borderRadius.xl,
    },
    cardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderWarm,
      paddingBottom: 8,
    },
    cardTitle: {
      ...typography.labelBold,
      color: colors.primary,
      fontSize: 12,
      textTransform: 'uppercase',
    },
    clientDetailRow: { paddingTop: 2, gap: 3 },
    clientName: {
      ...typography.bodySm,
      fontFamily: fonts.interBold,
      color: colors.onSurface,
      fontSize: 15,
    },
    clientMeta: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 12.5,
    },
    phoneRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
    deliveryBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      padding: 8,
      borderRadius: borderRadius.lg,
      marginTop: 4,
    },
    deliveryText: { ...typography.metadata, color: colors.onSurface, fontSize: 12, flex: 1 },
    paymentGrid: { gap: 8, paddingTop: 2 },
    paymentRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    payProgressBox: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.lg,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      padding: 12,
      gap: 6,
    },
    payProgressHead: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    payProgressLabel: {
      ...typography.metadata,
      fontFamily: fonts.interSemiBold,
      color: colors.onSurfaceVariant,
      fontSize: 12,
    },
    payProgressPct: {
      ...typography.labelBold,
      ...tabularNums,
      fontSize: 12.5,
    },
    payBarBg: {
      height: 9,
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerHigh,
      overflow: 'hidden',
    },
    payBarFill: {
      height: '100%',
      borderRadius: borderRadius.full,
    },
    payProgressCaption: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11.5,
    },
    paymentLabel: { ...typography.bodySm, color: colors.onSurfaceVariant, fontSize: 12.5 },
    paymentValue: {
      ...typography.bodySm,
      ...tabularNums,
      color: colors.onSurface,
      fontSize: 12.5,
    },
    paymentValueBold: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.onSurface,
      fontSize: 13.5,
    },
    balanceRow: {
      borderTopWidth: 1,
      borderTopColor: colors.borderWarm,
      paddingTop: 8,
      marginTop: 2,
    },
    balanceLabel: { ...typography.labelBold, color: colors.onSurface, fontSize: 13.5 },
    balanceValue: { ...typography.headlineMd, ...tabularNums, fontSize: 15.5 },
    abonosHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderWarm,
      paddingBottom: 8,
    },
    abonosTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      flex: 1,
    },
    addAbonoBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.primaryContainer,
      paddingHorizontal: 12,
      minHeight: 44,
      borderRadius: borderRadius.lg,
    },
    addAbonoBtnText: {
      ...typography.labelBold,
      color: colors.onPrimaryContainer,
      fontSize: 12.5,
    },
    abonoEmptyText: {
      ...typography.bodySm,
      color: colors.onSurfaceVariant,
      paddingVertical: 4,
    },
    abonoRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      paddingVertical: 10,
    },
    abonoRowBorder: {
      borderBottomWidth: 1,
      borderBottomColor: colors.borderWarm,
    },
    abonoMethod: {
      ...typography.labelBold,
      color: colors.onSurface,
      fontSize: 13,
    },
    abonoMeta: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11.5,
      marginTop: 2,
    },
    abonoObs: {
      ...typography.metadata,
      color: colors.outline,
      fontSize: 11.5,
      marginTop: 2,
    },
    abonoAmounts: { alignItems: 'flex-end' },
    abonoOrig: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.tertiary,
      fontSize: 13.5,
    },
    abonoUsd: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11,
    },
    recipeRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 9,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderWarm,
    },
    recipeName: { ...typography.bodySm, fontFamily: fonts.interSemiBold, color: colors.onSurface },
    recipePriceSub: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11.5,
    },
    recipeSubtotal: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.onSurface,
      fontSize: 13,
    },
    totalOrderBox: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingTop: 8,
      marginTop: 2,
    },
    totalOrderLabel: { ...typography.titleSm, color: colors.onSurface, fontSize: 15 },
    totalOrderVal: {
      ...typography.headlineMd,
      ...tabularNums,
      color: colors.primary,
      fontSize: 18,
    },
    notesBox: {
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      padding: spacing.md,
      borderRadius: borderRadius.xl,
      gap: 4,
    },
    notesTitle: {
      ...typography.labelBold,
      color: colors.onSurfaceVariant,
      fontSize: 11,
      textTransform: 'uppercase',
    },
    notesText: { ...typography.bodySm, color: colors.onSurface, fontSize: 13 },
    earlyHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.gutter,
      paddingTop: spacing.xs,
    },
    stockErrorRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
    stockErrorDesc: { ...typography.bodySm, color: colors.onSurface, lineHeight: 20, flex: 1 },
    sheetLabel: {
      ...typography.labelBold,
      color: colors.onSurface,
      marginBottom: 8,
    },
    chipsRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
      marginBottom: spacing.md,
    },
    chip: {
      paddingHorizontal: 14,
      minHeight: 44,
      justifyContent: 'center',
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    chipActive: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryContainer,
    },
    chipText: {
      ...typography.labelCaption,
      color: colors.onSurfaceVariant,
      fontSize: 12.5,
    },
    chipTextActive: {
      ...typography.labelBold,
      color: colors.onPrimaryContainer,
      fontSize: 12.5,
    },
    sheetActions: {
      flexDirection: 'row',
      gap: 10,
      marginTop: spacing.sm,
    },
    checkRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      minHeight: 48,
      padding: 12,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      marginBottom: spacing.md,
    },
    checkTitle: {
      ...typography.labelBold,
      color: colors.onSurface,
      fontSize: 13.5,
    },
    checkSub: {
      ...typography.metadata,
      color: colors.onSurfaceVariant,
      fontSize: 11.5,
      marginTop: 2,
    },
    confirmCancelBtn: {
      flex: 1,
      minHeight: 48,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.error,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
    },
    confirmCancelText: {
      ...typography.buttonText,
      color: colors.onError,
      fontSize: 14,
    },
  });
