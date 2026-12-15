import { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Linking,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { ScreenWrapper } from '../../components/navigation/ScreenWrapper';
import { Card, Badge, Button, Input, Loading, ErrorMessage } from '../../components/ui';
import { CenterModal, SheetModal } from '../../components/ui/Modal';
import { colors, fonts, typography, spacing, borderRadius, shadows, tabularNums } from '../../lib/theme';
import {
  usePedidoById,
  usePedidoPagos,
  useCambiarEstadoPedidoMutation,
  useRegistrarPagoPedidoMutation,
  useCancelarPedidoMutation,
} from '../../lib/hooks/usePedidos';
import { useCurrency } from '../../lib/currency';
import { useAuth } from '../../auth';
import apiClient from '../../lib/api/client';
import { ENDPOINTS } from '../../lib/api/endpoints';

const SEGUIMIENTO_ENTREGA = ['Por Preparar', 'En Cocina', 'Listo', 'Entregado'];
const STEP_ICONS = {
  'Por Preparar': 'receipt-long',
  'En Cocina': 'soup-kitchen',
  Listo: 'inventory',
  Entregado: 'local-shipping',
};
const MONEDAS = ['USD', 'Bs', 'EUR'];
const METODOS_PAGO = [
  'Pago Movil',
  'Zelle',
  'Efectivo USD',
  'Efectivo Bs',
  'Punto',
  'Transferencia',
];

const normalizarTelefonoVE = (raw) => {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0') && digits.length === 11) return `58${digits.slice(1)}`;
  if (digits.startsWith('4') && digits.length === 10) return `58${digits}`;
  if (digits.startsWith('58') && digits.length >= 12) return digits;
  return digits.length >= 10 ? digits : '';
};

const formatMontoMoneda = (monto, moneda) => {
  const n = parseFloat(monto || 0);
  if (moneda === 'Bs') return `Bs ${n.toFixed(2)}`;
  if (moneda === 'EUR') return `€${n.toFixed(2)}`;
  return `$${n.toFixed(2)}`;
};

export const DetallePedidoScreen = ({ route, navigation }) => {
  const pedidoId = route?.params?.pedidoId;
  const { data: pedido, loading, error, refetch } = usePedidoById(pedidoId);
  const { data: pagosData, loading: loadingPagos, refetch: refetchPagos } = usePedidoPagos(pedidoId);
  const cambiarEstadoMutation = useCambiarEstadoPedidoMutation();
  const registrarPagoMutation = useRegistrarPagoPedidoMutation();
  const cancelarPedidoMutation = useCancelarPedidoMutation();
  const { formatDual } = useCurrency();
  const { user } = useAuth();

  const [saving, setSaving] = useState(false);
  const [stockError, setStockError] = useState(null);

  // Modal de abono multi-moneda
  const [showAbonoModal, setShowAbonoModal] = useState(false);
  const [abonoMonto, setAbonoMonto] = useState('');
  const [abonoMoneda, setAbonoMoneda] = useState('USD');
  const [abonoMetodo, setAbonoMetodo] = useState('Pago Movil');
  const [abonoReferencia, setAbonoReferencia] = useState('');
  const [abonoObs, setAbonoObs] = useState('');

  // Modal de cancelacion
  const [showCancelarModal, setShowCancelarModal] = useState(false);
  const [cancelMotivo, setCancelMotivo] = useState('');
  const [reintegrarInv, setReintegrarInv] = useState(true);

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
            <MaterialIcons name="arrow-back" size={24} color={colors.onSurface} />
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
            <MaterialIcons name="arrow-back" size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.orderId}>Detalle de Pedido</Text>
        </View>
        <ErrorMessage message={error || 'Pedido no encontrado'} />
      </ScreenWrapper>
    );
  }

  const detalles = Array.isArray(pedido.DetallePedidos) ? pedido.DetallePedidos : [];
  const pagos = Array.isArray(pagosData?.pagos) ? pagosData.pagos : [];
  const total = parseFloat(pedido.costo_total || 0);
  const abonado = pagos.length > 0 && pagosData?.total_abonado_usd !== undefined
    ? parseFloat(pagosData.total_abonado_usd || 0)
    : parseFloat(pedido.monto_abonado || 0);
  const balance = pagos.length > 0 && pagosData?.saldo_pendiente_usd !== undefined
    ? Math.max(0, parseFloat(pagosData.saldo_pendiente_usd || 0))
    : Math.max(0, total - abonado);
  const esPagado = pedido.estado_pago === 'Pagado';
  const esCancelado = pedido.estado_entrega === 'Cancelado';
  const pagoPct = total > 0
    ? Math.min(100, Math.max(0, Math.round((abonado / total) * 100)))
    : (esPagado ? 100 : 0);
  const rolUsuario = String(user?.rol || '').toLowerCase();
  const puedeCancelar =
    (rolUsuario === 'admin' || rolUsuario === 'desarrollador') &&
    pedido.estado_entrega !== 'Entregado' &&
    !esCancelado;
  const puedeReintegrar =
    pedido.estado_entrega === 'En Cocina' || pedido.estado_entrega === 'Listo';

  // Lógica de avance secuencial de estado (paridad estricta con app.js web)
  const idx = SEGUIMIENTO_ENTREGA.indexOf(pedido.estado_entrega);
  const nextEstado =
    !esCancelado && idx >= 0 && idx < SEGUIMIENTO_ENTREGA.length - 1
      ? SEGUIMIENTO_ENTREGA[idx + 1]
      : null;

  const parseStockError = (message) => {
    const match = /Stock insuficiente para ([^.]+)\.\s*Requerido: ([\d.]+), Disponible: ([\d.]+)/.exec(message || '');
    if (!match) return { nombre: null, requerido: null, disponible: null, raw: message };
    return { nombre: match[1].trim(), requerido: match[2], disponible: match[3], raw: message };
  };

  const handlePasarEstado = async (targetEstado) => {
    setSaving(true);
    try {
      await cambiarEstadoMutation.mutateAsync({
        pedidoId,
        payload: { estado_entrega: targetEstado },
      });
      await refetch();
      Alert.alert(
        'Pedido Actualizado',
        targetEstado === 'En Cocina'
          ? 'Pedido en cocina. El inventario se descontó automáticamente con FIFO/FEFO.'
          : `El pedido avanzó a estado "${targetEstado}".`
      );
    } catch (err) {
      const message = err?.message || 'Error al actualizar el estado';
      if (message.includes('Stock insuficiente')) {
        setStockError(parseStockError(message));
      } else {
        Alert.alert('No se pudo actualizar', message);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleMarcarPagado = async () => {
    setSaving(true);
    try {
      await cambiarEstadoMutation.mutateAsync({
        pedidoId,
        payload: {
          estado_pago: 'Pagado',
          monto_abonado: total,
        },
      });
      await Promise.all([refetch(), refetchPagos()]);
      Alert.alert('Cobro Registrado', 'El pedido ha sido marcado como totalmente Pagado.');
    } catch (err) {
      Alert.alert('Error', err.message || 'No se pudo actualizar el pago');
    } finally {
      setSaving(false);
    }
  };

  const abrirModalAbono = () => {
    setAbonoMonto(balance > 0 ? balance.toFixed(2) : '');
    setAbonoMoneda('USD');
    setAbonoMetodo('Pago Movil');
    setAbonoReferencia('');
    setAbonoObs('');
    setShowAbonoModal(true);
  };

  const handleRegistrarAbono = async () => {
    const montoNum = parseFloat(String(abonoMonto).replace(',', '.'));
    if (!Number.isFinite(montoNum) || montoNum <= 0) {
      Alert.alert('Monto inválido', 'Ingresa un monto mayor a 0.');
      return;
    }
    setSaving(true);
    try {
      await registrarPagoMutation.mutateAsync({
        pedidoId,
        payload: {
          monto: montoNum,
          moneda: abonoMoneda,
          metodo_pago: abonoMetodo,
          referencia: abonoReferencia.trim() || undefined,
          observaciones: abonoObs.trim() || undefined,
        },
      });
      setShowAbonoModal(false);
      await Promise.all([refetch(), refetchPagos()]);
      Alert.alert(
        'Abono Registrado',
        `Se registró ${formatMontoMoneda(montoNum, abonoMoneda)} (${abonoMetodo}).`
      );
    } catch (err) {
      Alert.alert('No se pudo registrar el abono', err?.message || 'Error al guardar el pago');
    } finally {
      setSaving(false);
    }
  };

  const handleReciboWhatsApp = async () => {
    const clienteNombre = `${pedido.Cliente?.nombre || 'Cliente General'} ${pedido.Cliente?.apellido || ''}`.trim();
    const fechaEnt = pedido.fecha_entrega ? String(pedido.fecha_entrega).slice(0, 10) : 'Por definir';
    const lineasItems = detalles.map((d) => {
      const cant = parseFloat(d.cantidad || 0);
      const precioU = parseFloat(d.precio_unitario || 0);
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
        lineas.push(`- ${formatMontoMoneda(p.monto_original, p.moneda)} (${p.metodo_pago}${ref})`);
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
      Alert.alert('WhatsApp no disponible', 'No se pudo abrir WhatsApp en este dispositivo.');
    }
  };

  const abrirModalCancelar = () => {
    setCancelMotivo('');
    setReintegrarInv(puedeReintegrar);
    setShowCancelarModal(true);
  };

  const handleCancelarPedido = async () => {
    const motivoLimpio = cancelMotivo.trim();
    if (!motivoLimpio) {
      Alert.alert('Motivo requerido', 'Indica el motivo de la cancelación.');
      return;
    }
    setSaving(true);
    try {
      const res = await cancelarPedidoMutation.mutateAsync({
        pedidoId,
        payload: {
          reintegrar_inventario: puedeReintegrar ? reintegrarInv : false,
          motivo: motivoLimpio,
        },
      });
      const payload = res?.data?.data || res?.data || {};
      setShowCancelarModal(false);
      await Promise.all([refetch(), refetchPagos()]);
      Alert.alert(
        'Pedido Cancelado',
        payload.reintegrado
          ? `Pedido cancelado y stock reintegrado (${payload.lotes_afectados ?? 0} lotes).`
          : 'El pedido ha sido cancelado correctamente.'
      );
    } catch (err) {
      Alert.alert('No se pudo cancelar', err?.message || 'Error al cancelar el pedido');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenWrapper>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        {/* Encabezado con ID y navegación */}
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel="Volver"
          >
            <MaterialIcons name="arrow-back" size={24} color={colors.onSurface} />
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

        {/* Indicador visual de progreso de 4 pasos o banner de Cancelado */}
        {esCancelado ? (
          <View style={styles.cancelledBanner}>
            <MaterialIcons name="cancel" size={22} color={colors.error} />
            <View style={{ flex: 1 }}>
              <Text style={styles.cancelledTitle}>Pedido Cancelado</Text>
              <Text style={styles.cancelledSub}>
                {pedido.motivo_cancelacion || 'Este pedido fue cancelado y no continúa en producción.'}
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
                const isDone = idx > stepIdx || (idx === SEGUIMIENTO_ENTREGA.length - 1 && stepIdx === idx);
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
                        <MaterialIcons
                          name={isDone ? 'check' : STEP_ICONS[step]}
                          size={15}
                          color={
                            isDone
                              ? colors.white
                              : isCurrent
                                ? colors.onPrimaryContainer
                                : colors.outline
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
          {nextEstado ? (
            <TouchableOpacity
              style={[styles.quickActionBtn, styles.quickActionNext, saving && { opacity: 0.6 }]}
              onPress={() => handlePasarEstado(nextEstado)}
              disabled={saving}
              activeOpacity={0.7}
            >
              <MaterialIcons name="sync-alt" size={18} color={colors.onPrimaryContainer} />
              <Text style={styles.quickActionNextText}>Pasar a {nextEstado}</Text>
            </TouchableOpacity>
          ) : null}

          {!esCancelado && !esPagado ? (
            <TouchableOpacity
              style={[styles.quickActionBtn, styles.quickActionPay, saving && { opacity: 0.6 }]}
              onPress={handleMarcarPagado}
              disabled={saving}
              activeOpacity={0.7}
            >
              <MaterialIcons name="done-all" size={18} color={colors.white} />
              <Text style={styles.quickActionPayText}>Marcar Pagado</Text>
            </TouchableOpacity>
          ) : !esCancelado ? (
            <View style={styles.paidBadgeBox}>
              <MaterialIcons name="check-circle" size={16} color={colors.tertiary} />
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
            <MaterialIcons name="chat" size={18} color={colors.tertiary} />
            <Text style={styles.quickActionWaText}>Recibo WhatsApp</Text>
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
              <MaterialIcons name="cancel" size={18} color={colors.error} />
              <Text style={styles.quickActionCancelText}>Cancelar Pedido</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Tarjeta de Cliente */}
        <Card style={styles.card}>
          <View style={styles.cardHeader}>
            <MaterialIcons name="person" size={20} color={colors.primary} />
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
                <MaterialIcons name="phone" size={14} color={colors.primary} />
                <Text style={styles.clientMeta}>{pedido.Cliente.telefono}</Text>
              </View>
            ) : null}
            {pedido.es_delivery ? (
              <View style={styles.deliveryBadge}>
                <MaterialIcons name="delivery-dining" size={16} color={colors.primary} />
                <Text style={styles.deliveryText}>
                  Delivery: {pedido.direccion_delivery || 'Dirección indicada al cliente'}
                </Text>
              </View>
            ) : null}
          </View>
        </Card>

        {/* Tarjeta de Pagos */}
        <Card style={styles.card}>
          <View style={styles.cardHeader}>
            <MaterialIcons name="payments" size={20} color={colors.primary} />
            <Text style={styles.cardTitle}>Balance de Pago</Text>
          </View>
          <View style={styles.paymentGrid}>
            <View style={styles.paymentRow}>
              <Text style={styles.paymentLabel}>Estado de pago:</Text>
              <Badge
                label={pedido.estado_pago || 'Pendiente'}
                variant={esPagado ? 'success' : pedido.estado_pago === 'Abonado' ? 'enCocina' : 'warning'}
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
                      width: `${pagoPct}%`,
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
              <Text style={[styles.balanceValue, balance > 0 ? { color: colors.error } : { color: colors.tertiary }]}>
                {formatDual(balance)}
              </Text>
            </View>
          </View>
        </Card>

        {/* Historial de Abonos Multi-moneda */}
        <Card style={styles.card}>
          <View style={styles.abonosHeader}>
            <View style={styles.abonosTitleRow}>
              <MaterialIcons name="receipt-long" size={20} color={colors.primary} />
              <Text style={styles.cardTitle}>Historial de Abonos ({pagos.length})</Text>
            </View>
            {!esPagado && !esCancelado ? (
              <TouchableOpacity
                style={styles.addAbonoBtn}
                onPress={abrirModalAbono}
                disabled={saving}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Registrar Abono"
              >
                <MaterialIcons name="add" size={16} color={colors.onPrimaryContainer} />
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
                      ≈ ${parseFloat(p.monto_usd || 0).toFixed(2)}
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
            <MaterialIcons name="bakery-dining" size={20} color={colors.primary} />
            <Text style={styles.cardTitle}>Recetas Solicitadas ({detalles.length})</Text>
          </View>

          {detalles.map((d, i) => {
            const precioU = parseFloat(d.precio_unitario || 0);
            const cant = parseFloat(d.cantidad || 0);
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
            <Text style={styles.notesTitle}>Observaciones:</Text>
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
          <MaterialIcons name="warning-amber" size={24} color={colors.error} />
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

      {/* SheetModal: Registrar Abono Multi-moneda */}
      <SheetModal
        visible={showAbonoModal}
        onClose={() => !saving && setShowAbonoModal(false)}
        title="Registrar Abono"
      >
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <Input
            label={`Monto (${abonoMoneda})`}
            value={abonoMonto}
            onChangeText={setAbonoMonto}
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
                  onPress={() => setAbonoMoneda(m)}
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
                  onPress={() => setAbonoMetodo(met)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>{met}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Input
            label="Referencia (opcional)"
            value={abonoReferencia}
            onChangeText={setAbonoReferencia}
            placeholder="Ej. 00123456"
          />

          <Input
            label="Observaciones (opcional)"
            value={abonoObs}
            onChangeText={setAbonoObs}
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
              style={{ flex: 1 }}
            />
          </View>
        </ScrollView>
      </SheetModal>

      {/* SheetModal: Cancelar Pedido */}
      <SheetModal
        visible={showCancelarModal}
        onClose={() => !saving && setShowCancelarModal(false)}
        title={`Cancelar Pedido #${pedido.id_pedido}`}
      >
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <Input
            label="Motivo de cancelación"
            value={cancelMotivo}
            onChangeText={setCancelMotivo}
            placeholder="Ej. Cliente reprogramó entrega..."
            multiline
            autoCapitalize="sentences"
          />

          {puedeReintegrar ? (
            <TouchableOpacity
              style={styles.checkRow}
              onPress={() => setReintegrarInv((prev) => !prev)}
              activeOpacity={0.7}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: reintegrarInv }}
            >
              <MaterialIcons
                name={reintegrarInv ? 'check-box' : 'check-box-outline-blank'}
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
        </ScrollView>
      </SheetModal>
    </ScreenWrapper>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: spacing.gutter, paddingBottom: 40, gap: spacing.sm },
  emptyText: { ...typography.bodySm, textAlign: 'center', padding: spacing.xl, color: colors.onSurfaceVariant },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.xs,
    paddingTop: 4,
  },
  backBtn: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  orderId: { ...typography.headlineMd, ...tabularNums, fontSize: 20, color: colors.onSurface },
  orderDates: { ...typography.metadata, ...tabularNums, color: colors.onSurfaceVariant, fontSize: 11 },
  cancelledBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.errorContainer,
    borderWidth: 1,
    borderColor: `${colors.error}45`,
    padding: spacing.md,
    borderRadius: borderRadius.lg,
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
    borderRadius: borderRadius.lg,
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
  stepConnectorSpacer: {
    flex: 1,
  },
  stepConnectorActive: {
    backgroundColor: colors.tertiary,
  },
  stepConnectorIdle: {
    backgroundColor: colors.outlineVariant,
  },
  stepCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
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
    fontSize: 10,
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
    gap: spacing.sm,
    marginVertical: 4,
    flexWrap: 'wrap',
  },
  quickActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    flex: 1,
    minWidth: 140,
    ...shadows.sm,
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
    color: colors.white,
    fontSize: 13,
  },
  paidBadgeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: `${colors.tertiaryContainer}30`,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: borderRadius.md,
  },
  paidBadgeText: {
    ...typography.labelBold,
    color: colors.tertiary,
    fontSize: 12,
  },
  card: { padding: spacing.md, gap: spacing.xs, borderRadius: borderRadius.lg },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceVariant,
    paddingBottom: 6,
  },
  cardTitle: {
    ...typography.labelBold,
    color: colors.primary,
    fontSize: 12,
    textTransform: 'uppercase',
  },
  clientDetailRow: { paddingTop: 4, gap: 2 },
  clientName: { ...typography.bodySm, fontFamily: fonts.interBold, color: colors.onSurface, fontSize: 15 },
  clientMeta: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 12 },
  deliveryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surfaceContainerLow,
    padding: 6,
    borderRadius: borderRadius.md,
    marginTop: 4,
  },
  deliveryText: { ...typography.metadata, color: colors.onSurface, fontSize: 12 },
  paymentGrid: { gap: 6, paddingTop: 4 },
  paymentRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  payProgressBox: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.md,
    padding: 10,
    gap: 6,
    marginVertical: 2,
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
    fontSize: 12,
  },
  payBarBg: {
    height: 8,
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
    fontSize: 11,
  },
  paymentLabel: { ...typography.bodySm, color: colors.onSurfaceVariant, fontSize: 12 },
  paymentValue: { ...typography.bodySm, ...tabularNums, color: colors.onSurface, fontSize: 12 },
  paymentValueBold: { ...typography.labelBold, ...tabularNums, color: colors.onSurface, fontSize: 13 },
  balanceRow: {
    borderTopWidth: 1,
    borderTopColor: colors.surfaceVariant,
    paddingTop: 6,
    marginTop: 2,
  },
  balanceLabel: { ...typography.labelBold, color: colors.onSurface, fontSize: 13 },
  balanceValue: { ...typography.headlineMd, ...tabularNums, fontSize: 15 },
  recipeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceVariant,
  },
  recipeName: { ...typography.bodySm, fontFamily: fonts.interSemiBold, color: colors.onSurface },
  recipePriceSub: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 11 },
  recipeSubtotal: { ...typography.labelBold, color: colors.onSurface, fontSize: 13 },
  totalOrderBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: spacing.sm,
    marginTop: 4,
  },
  totalOrderLabel: { ...typography.titleSm, color: colors.onSurface, fontSize: 15 },
  totalOrderVal: { ...typography.headlineMd, color: colors.primary, fontSize: 18 },
  notesBox: {
    backgroundColor: colors.surfaceContainerLow,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    gap: 2,
  },
  notesTitle: { ...typography.labelBold, color: colors.onSurfaceVariant, fontSize: 11 },
  notesText: { ...typography.bodySm, color: colors.onSurface, fontSize: 12 },
  earlyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.gutter,
    paddingTop: spacing.xs,
  },
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  stockErrorRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  stockErrorDesc: { ...typography.bodySm, color: colors.onSurface, lineHeight: 20, flex: 1 },
  quickActionWa: {
    backgroundColor: `${colors.tertiaryContainer}35`,
    borderWidth: 1,
    borderColor: colors.tertiary,
  },
  quickActionWaText: {
    ...typography.buttonText,
    color: colors.tertiary,
    fontSize: 13,
  },
  quickActionCancel: {
    backgroundColor: colors.errorContainer,
    borderWidth: 1,
    borderColor: `${colors.error}40`,
  },
  quickActionCancelText: {
    ...typography.buttonText,
    color: colors.error,
    fontSize: 13,
  },
  abonosHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceVariant,
    paddingBottom: 6,
  },
  abonosTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  addAbonoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 10,
    minHeight: 36,
    borderRadius: borderRadius.full,
  },
  addAbonoBtnText: {
    ...typography.labelBold,
    color: colors.onPrimaryContainer,
    fontSize: 12,
  },
  abonoEmptyText: {
    ...typography.bodySm,
    color: colors.onSurfaceVariant,
    paddingVertical: spacing.xs,
  },
  abonoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: 8,
  },
  abonoRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.surfaceVariant,
  },
  abonoMethod: {
    ...typography.labelBold,
    color: colors.onSurface,
    fontSize: 13,
  },
  abonoMeta: {
    ...typography.metadata,
    color: colors.onSurfaceVariant,
    fontSize: 11,
    marginTop: 2,
  },
  abonoObs: {
    ...typography.metadata,
    color: colors.outline,
    fontSize: 11,
    marginTop: 2,
  },
  abonoAmounts: {
    alignItems: 'flex-end',
  },
  abonoOrig: {
    ...typography.labelBold,
    color: colors.tertiary,
    fontSize: 13,
  },
  abonoUsd: {
    ...typography.metadata,
    color: colors.onSurfaceVariant,
    fontSize: 11,
  },
  sheetLabel: {
    ...typography.labelBold,
    color: colors.onSurface,
    marginBottom: spacing.xs,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: spacing.md,
  },
  chip: {
    paddingHorizontal: 12,
    minHeight: 40,
    justifyContent: 'center',
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  chipActive: {
    backgroundColor: colors.primaryContainer,
    borderColor: colors.primaryContainer,
  },
  chipText: {
    ...typography.labelCaption,
    color: colors.onSurfaceVariant,
    fontSize: 12,
  },
  chipTextActive: {
    ...typography.labelBold,
    color: colors.onPrimaryContainer,
    fontSize: 12,
  },
  sheetActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceContainerLow,
    marginBottom: spacing.md,
  },
  checkTitle: {
    ...typography.labelBold,
    color: colors.onSurface,
    fontSize: 13,
  },
  checkSub: {
    ...typography.metadata,
    color: colors.onSurfaceVariant,
    fontSize: 11,
    marginTop: 2,
  },
  confirmCancelBtn: {
    flex: 1,
    height: 52,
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
