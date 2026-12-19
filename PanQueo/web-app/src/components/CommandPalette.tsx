import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Search,
  X,
  CalendarDays,
  ClipboardList,
  PlusCircle,
  PackagePlus,
  BarChart3,
  UserPlus,
  Sun,
  Moon,
  Users,
  Boxes,
  CornerDownLeft,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Cliente, Ingrediente, Pedido } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

interface PaletteItem {
  id: string;
  group: 'Acciones rápidas' | 'Pedidos' | 'Clientes' | 'Ingredientes';
  title: string;
  subtitle?: string;
  meta?: string;
  icon: LucideIcon;
  keywords: string;
  onSelect: () => void;
}

function normalize(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const navigate = useNavigate();
  const { esAdminODev, puedeGestionarCatalogo } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const pedidosQuery = useQuery({
    queryKey: ['palette-pedidos'],
    enabled: open,
    staleTime: 30_000,
    queryFn: async () => {
      const res = await apiFetch<Pedido[] | { pedidos?: Pedido[] }>('/pedidos?limit=100');
      if (Array.isArray(res.data)) return res.data;
      return res.data?.pedidos ?? [];
    },
  });

  const clientesQuery = useQuery({
    queryKey: ['clientes'],
    enabled: open,
    staleTime: 30_000,
    queryFn: async () => {
      const res = await apiFetch<{ clientes?: Cliente[] } | Cliente[]>('/clientes?limit=100');
      if (Array.isArray(res.data)) return res.data;
      return res.data?.clientes ?? [];
    },
  });

  const ingredientesQuery = useQuery({
    queryKey: ['ingredientes'],
    enabled: open,
    staleTime: 30_000,
    queryFn: async () => {
      const res = await apiFetch<{ ingredientes?: Ingrediente[] } | Ingrediente[]>(
        '/inventario/ingredientes',
      );
      if (Array.isArray(res.data)) return res.data;
      return res.data?.ingredientes ?? [];
    },
  });

  const items = useMemo<PaletteItem[]>(() => {
    const q = normalize(query);
    const go = (path: string) => {
      onClose();
      navigate(path);
    };

    const quickActions: PaletteItem[] = [
      {
        id: 'action-agenda',
        group: 'Acciones rápidas',
        title: 'Ir a Agenda',
        subtitle: 'Producción diaria y entregas programadas',
        icon: CalendarDays,
        keywords: 'agenda produccion entregas calendario comanda cocina',
        onSelect: () => go('/agenda'),
      },
      {
        id: 'action-nuevo-pedido',
        group: 'Acciones rápidas',
        title: 'Nuevo Pedido',
        subtitle: 'Crear pedido y validar stock FEFO',
        icon: PlusCircle,
        keywords: 'nuevo pedido crear orden venta',
        onSelect: () => go('/pedidos'),
      },
      {
        id: 'action-registrar-lote',
        group: 'Acciones rápidas',
        title: 'Registrar Lote',
        subtitle: 'Ingresar stock al inventario FEFO',
        icon: PackagePlus,
        keywords: 'registrar lote inventario stock ingrediente vencimiento',
        onSelect: () => go('/inventario'),
      },
      ...(puedeGestionarCatalogo
        ? [
            {
              id: 'action-reportes',
              group: 'Acciones rápidas' as const,
              title: 'Reportes',
              subtitle: 'Ingresos, inventario y exportaciones PDF/Excel',
              icon: BarChart3,
              keywords: 'reportes estadisticas pdf excel finanzas',
              onSelect: () => go('/reportes'),
            },
          ]
        : []),
      ...(esAdminODev
        ? [
            {
              id: 'action-crear-usuario',
              group: 'Acciones rápidas' as const,
              title: 'Crear Usuario',
              subtitle: 'Dar de alta un nuevo miembro del equipo',
              icon: UserPlus,
              keywords: 'crear usuario admin rol cuenta equipo',
              onSelect: () => go('/usuarios?nuevo=1'),
            },
          ]
        : []),
      {
        id: 'action-tema',
        group: 'Acciones rápidas',
        title: 'Cambiar Tema',
        subtitle: isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro',
        icon: isDark ? Sun : Moon,
        keywords: 'cambiar tema modo oscuro claro dark light apariencia',
        onSelect: () => {
          toggleTheme();
          onClose();
        },
      },
    ];

    const filteredActions = q
      ? quickActions.filter(
          (a) => normalize(a.title).includes(q) || normalize(a.keywords).includes(q),
        )
      : quickActions;

    const pedidos = pedidosQuery.data ?? [];
    const matchedPedidos: PaletteItem[] = (
      q
        ? pedidos.filter((p) => {
            const idStr = `#${p.id_pedido} ${p.id_pedido}`;
            const cliente = `${p.Cliente?.nombre ?? ''} ${p.Cliente?.apellido ?? ''}`;
            return (
              normalize(idStr).includes(q) ||
              normalize(cliente).includes(q) ||
              normalize(p.estado_entrega).includes(q)
            );
          })
        : pedidos.slice(0, 3)
    )
      .slice(0, 6)
      .map((p) => {
        const cliente =
          `${p.Cliente?.nombre ?? ''} ${p.Cliente?.apellido ?? ''}`.trim() || 'Sin cliente';
        return {
          id: `pedido-${p.id_pedido}`,
          group: 'Pedidos',
          title: `Pedido #${p.id_pedido} · ${cliente}`,
          subtitle: `${p.estado_entrega} · ${p.estado_pago}`,
          meta: `$ ${Number(p.costo_total ?? 0).toFixed(2)}`,
          icon: ClipboardList,
          keywords: `${p.id_pedido} ${cliente}`,
          onSelect: () => go(`/pedidos?pedido=${p.id_pedido}`),
        };
      });

    const clientes = clientesQuery.data ?? [];
    const matchedClientes: PaletteItem[] = (
      q
        ? clientes.filter((c) => {
            const full = `${c.nombre} ${c.apellido ?? ''} ${c.telefono ?? ''} ${c.cedula ?? ''}`;
            return normalize(full).includes(q);
          })
        : []
    )
      .slice(0, 6)
      .map((c) => ({
        id: `cliente-${c.id_cliente}`,
        group: 'Clientes',
        title: `${c.nombre} ${c.apellido ?? ''}`.trim(),
        subtitle: [c.cedula ? `C.I. ${c.cedula}` : null, c.telefono].filter(Boolean).join(' · '),
        icon: Users,
        keywords: `${c.nombre} ${c.apellido ?? ''}`,
        onSelect: () => go('/clientes'),
      }));

    const ingredientes = ingredientesQuery.data ?? [];
    const matchedIngredientes: PaletteItem[] = (
      q
        ? ingredientes.filter((ing) => {
            const text = `${ing.nombre_ing} ${ing.categoria ?? ''} ${ing.unidad_medida}`;
            return normalize(text).includes(q);
          })
        : []
    )
      .slice(0, 6)
      .map((ing) => ({
        id: `ing-${ing.id_ingrediente}`,
        group: 'Ingredientes',
        title: ing.nombre_ing,
        subtitle: ing.categoria || 'Ingrediente de inventario',
        meta: `${Number(ing.stock_actual ?? 0).toFixed(2)} ${ing.unidad_medida}`,
        icon: Boxes,
        keywords: ing.nombre_ing,
        onSelect: () => go('/inventario'),
      }));

    return [...filteredActions, ...matchedPedidos, ...matchedClientes, ...matchedIngredientes];
  }, [
    query,
    esAdminODev,
    puedeGestionarCatalogo,
    isDark,
    toggleTheme,
    onClose,
    navigate,
    pedidosQuery.data,
    clientesQuery.data,
    ingredientesQuery.data,
  ]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setActiveIndex(0);
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (items.length === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (prev + 1) % items.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const selected = items[activeIndex];
        if (selected) selected.onSelect();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, items, activeIndex, onClose]);

  useEffect(() => {
    if (!open || !listRef.current) return;
    const activeEl = listRef.current.querySelector<HTMLElement>('[data-active="true"]');
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  if (!open) return null;

  const grouped: Array<{ group: PaletteItem['group']; entries: Array<{ item: PaletteItem; index: number }> }> = [];
  items.forEach((item, index) => {
    const existing = grouped.find((g) => g.group === item.group);
    if (existing) {
      existing.entries.push({ item, index });
    } else {
      grouped.push({ group: item.group, entries: [{ item, index }] });
    }
  });

  const isLoading = pedidosQuery.isLoading || clientesQuery.isLoading || ingredientesQuery.isLoading;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Búsqueda rápida de PanQueo"
    >
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-xl rounded-2xl bg-[var(--pq-surface)] text-[var(--pq-on-surface)] border border-[var(--pq-border)] shadow-2xl overflow-hidden flex flex-col max-h-[75vh]">
        {/* Search Input */}
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--pq-border)]">
          <Search className="w-4 h-4 text-[var(--pq-accent-text)] shrink-0" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar pedidos (#id), clientes, ingredientes o acciones..."
            aria-label="Buscar en PanQueo"
            className="flex-1 bg-transparent text-sm text-[var(--pq-on-surface)] placeholder:text-[var(--pq-on-surface-muted)] outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpiar búsqueda"
              className="p-1 rounded-lg text-[var(--pq-on-surface-muted)] hover:bg-[var(--pq-surface-2)]"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md border border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[10px] font-bold text-[var(--pq-on-surface-muted)]">
            ESC
          </kbd>
        </div>

        {/* Results */}
        <div
          ref={listRef}
          role="listbox"
          aria-label="Resultados de búsqueda"
          className="flex-1 overflow-y-auto p-2 space-y-3"
        >
          {grouped.length === 0 ? (
            <div className="py-10 text-center text-sm text-[var(--pq-on-surface-muted)]">
              {isLoading ? 'Cargando datos...' : `Sin resultados para "${query}"`}
            </div>
          ) : (
            grouped.map(({ group, entries }) => (
              <div key={group}>
                <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)]">
                  {group}
                </div>
                <div className="space-y-0.5">
                  {entries.map(({ item, index }) => {
                    const Icon = item.icon;
                    const isActive = index === activeIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        data-active={isActive}
                        onMouseEnter={() => setActiveIndex(index)}
                        onClick={item.onSelect}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition ${
                          isActive
                            ? 'bg-[#ffc107] text-[#261a00]'
                            : 'text-[var(--pq-on-surface)] hover:bg-[var(--pq-surface-1)]'
                        }`}
                      >
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive ? 'text-[#261a00]' : 'text-[var(--pq-accent-text)]'
                          }`}
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold truncate">{item.title}</div>
                          {item.subtitle && (
                            <div
                              className={`text-xs truncate ${
                                isActive ? 'text-[#261a00]/80' : 'text-[var(--pq-on-surface-muted)]'
                              }`}
                            >
                              {item.subtitle}
                            </div>
                          )}
                        </div>
                        {item.meta && (
                          <span
                            className={`pq-num text-xs font-bold shrink-0 ${
                              isActive ? 'text-[#261a00]' : 'text-[var(--pq-accent-text)]'
                            }`}
                          >
                            {item.meta}
                          </span>
                        )}
                        {isActive && (
                          <CornerDownLeft className="w-3.5 h-3.5 shrink-0 opacity-75" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer hints */}
        <div className="px-4 py-2 border-t border-[var(--pq-border)] bg-[var(--pq-surface-1)] flex items-center justify-between text-[11px] text-[var(--pq-on-surface-muted)]">
          <div className="flex items-center gap-3">
            <span>↑↓ Navegar</span>
            <span>↵ Abrir</span>
            <span>Esc Cerrar</span>
          </div>
          <span className="pq-num font-semibold">{items.length} opciones</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
