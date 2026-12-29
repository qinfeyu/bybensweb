import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { InventoryItem, Order, PreOrder, Expense, Product, Customer, PromoCode, DeliveryPrice, BundleConfig, Popup, AppSettings, TabType } from '../types';
import { getAdminAuthHeaders, clearAdminSession, isAdminAuthError } from '../lib/supabase';
import {
  TrendingUp, ShoppingCart, DollarSign, Warehouse,
  AlertTriangle, CheckCircle, ChevronDown, BarChart2,
  ListOrdered, Users, Package, Zap, ArrowUp, ArrowDown,
  MapPin, RefreshCw, Check, Printer, Activity, Clock,
  CreditCard, Tag, Gift, Megaphone, Truck, ArrowRight, Boxes
} from 'lucide-react';

// ─────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────
interface DashboardPageProps {
  orders: Order[];
  preorders: PreOrder[];
  preorderItems: any[];
  inventoryItems: InventoryItem[];
  products: Product[];
  expenses: Expense[];
  eurRate: number;
  customers?: Customer[];
  lastSyncAt?: number;
  onUpdateOrderStatus?: (orderId: string, status: Order['status']) => void;
  promoCodes?: PromoCode[];
  deliveryPrices?: DeliveryPrice[];
  bundleConfig?: BundleConfig | null;
  giftConfig?: any | null;
  popups?: Popup[];
  settings?: AppSettings;
  onNavigate?: (tab: TabType) => void;
}

type Period = 'week' | 'month' | 'all';

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────
function fmtNum(n: number) { return Math.round(n).toLocaleString('fr-DZ'); }
function fmtEur(n: number) { return n.toLocaleString('fr-DZ', { maximumFractionDigits: 2 }); }
function fmtShort(n: number) { return n >= 1000000 ? `${(n / 1000000).toFixed(1).replace(/\.0$/, '')}M` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(Math.round(n)); }
function fmtPct(n: number) { return n.toFixed(1) + '%'; }

function getDateMs(o: Order | PreOrder | any): number {
  try { return new Date((o as any).created_at || (o as any).date || 0).getTime(); } catch { return 0; }
}

function isPosOrder(o: any): boolean {
  return o.source === 'POS' || o.source === 'POS Checkout' || String(o.id || '').startsWith('POS-');
}

/** Map an order line (productId/variant/flavor) down to an inventory_item + SKU when possible. */
function resolveLineInventory(it: any, products: Product[], inventoryItems: InventoryItem[]) {
  const pid = it.productId || it.product_id || '';
  if (pid) {
    const direct = inventoryItems.find(i => String(i.id).trim().toLowerCase() === String(pid).trim().toLowerCase());
    if (direct) return { inv: direct, sku: String(direct.id), product: null, variant: null };
  }
  const prod = products.find(p => p.id === pid || p.name === (it.name || it.product_name));
  if (prod) {
    const variants: any[] = prod.variants || [];
    const v = variants.find((vv: any) => vv.label === it.variant || vv.weight === it.variant || !it.variant);
    let sku = (v && v.sku) || prod.sku;
    if (v && it.flavor && v.flavorSkus && v.flavorSkus[it.flavor]) sku = v.flavorSkus[it.flavor];
    if (sku) {
      const inv = inventoryItems.find(i =>
        String(i.id).trim().toLowerCase() === String(sku).trim().toLowerCase() ||
        (i.sku && String(i.sku).trim().toLowerCase() === String(sku).trim().toLowerCase())
      );
      if (inv) return { inv, sku: String(inv.id), product: prod, variant: v };
    }
    return { inv: null, sku: sku || null, product: prod, variant: v };
  }
  return { inv: null, sku: null, product: null, variant: null };
}

function isToday(ms: number): boolean {
  const d = new Date(ms), now = new Date();
  return d.getDate() === now.getDate() && d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
}

function isInPeriod(ms: number, period: Period): boolean {
  if (period === 'all') return true;
  const days = period === 'week' ? 7 : 30;
  return ms >= Date.now() - days * 86400000;
}

function isInPrevPeriod(ms: number, period: Period): boolean {
  if (period === 'all') return false;
  const days = period === 'week' ? 7 : 30;
  const now = Date.now();
  return ms >= now - 2 * days * 86400000 && ms < now - days * 86400000;
}

/** Simple linear regression forecast: given data points, predict next point */
function linearForecast(data: number[]): number {
  const n = data.length;
  if (n === 0) return 0;
  if (n === 1) return data[0];
  const xs = data.map((_, i) => i + 1);
  const sumX = xs.reduce((s, x) => s + x, 0);
  const sumY = data.reduce((s, y) => s + y, 0);
  const sumXY = xs.reduce((s, x, i) => s + x * data[i], 0);
  const sumX2 = xs.reduce((s, x) => s + x * x, 0);
  const denom = n * sumX2 - sumX * sumX;
  if (denom === 0) return sumY / n;
  const slope = (n * sumXY - sumX * sumY) / denom;
  const intercept = (sumY - slope * sumX) / n;
  return Math.max(0, intercept + slope * (n + 1));
}

// ─────────────────────────────────────────────
// Sub-components
// ─────────────────────────────────────────────

/** Animated count-up number */
function AnimatedCounter({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const [display, setDisplay] = useState(0);
  const frame = useRef<number>(0);
  useEffect(() => {
    const start = performance.now();
    const duration = 900;
    const tick = (now: number) => {
      const p = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(value * eased);
      if (p < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [value]);
  return <>{decimals > 0 ? display.toFixed(decimals) : Math.round(display).toLocaleString('fr-DZ')}</>;
}

/** Period comparison badge: shows ▲/▼ % vs previous period */
function DeltaBadge({ current, previous, inverted = false }: { current: number; previous: number; inverted?: boolean }) {
  if (previous <= 0) return null;
  const pct = ((current - previous) / previous) * 100;
  const isGood = inverted ? pct <= 0 : pct >= 0;
  return (
    <span className={`flex items-center gap-0.5 text-[9px] font-bold ${isGood ? 'text-emerald-500' : 'text-rose-500'}`}>
      {pct >= 0 ? <ArrowUp className="w-2.5 h-2.5" /> : <ArrowDown className="w-2.5 h-2.5" />}
      {Math.abs(pct).toFixed(1)}%
    </span>
  );
}

/** Horizontal bar for channel / wilaya breakdowns */
function HBar({ label, value, total, color, sub }: { label: string; value: number; total: number; color: string; sub?: string }) {
  const pct = total > 0 ? (value / total) * 100 : 0;
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs">
        <span className="font-semibold text-slate-700">{label}</span>
        <span className="text-slate-500">{fmtNum(value)}{sub || ' DA'} <span className="text-slate-400">({pct.toFixed(0)}%)</span></span>
      </div>
      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
        <div className={`h-full rounded-full transition-all duration-700 ${color}`} style={{ width: `${Math.min(pct, 100)}%` }} />
      </div>
    </div>
  );
}

/** Stacked revenue bar chart with selectable range */
function RevenueBarChart({ orders, preorders, posOrders, monthCount }: { orders: Order[]; preorders: PreOrder[]; posOrders: Order[]; monthCount: 6 | 12 | 24 | 'all' }) {
  const months = useMemo(() => {
    const now = new Date();
    let count: number;
    if (monthCount === 'all') {
      let earliest = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      const consider = (ds: string | undefined | null) => {
        if (!ds) return;
        const t = new Date(ds).getTime();
        if (Number.isFinite(t) && t < earliest) earliest = t;
      };
      orders.forEach(o => consider(o.created_at || o.date));
      posOrders.forEach(o => consider(o.created_at || o.date));
      preorders.forEach(p => consider(p.date || p.created_at));
      const e = new Date(earliest);
      count = (now.getFullYear() - e.getFullYear()) * 12 + (now.getMonth() - e.getMonth()) + 1;
      count = Math.max(6, Math.min(count, 36));
    } else {
      count = monthCount;
    }
    return Array.from({ length: count }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (count - 1 - i), 1);
      const yr = d.getFullYear(), mo = d.getMonth();
      const match = (ds: string | undefined | null) => { if (!ds) return false; const dd = new Date(ds); return dd.getFullYear() === yr && dd.getMonth() === mo; };
      const online = orders.filter(o => !posOrders.includes(o) && o.status !== 'canceled' && match(o.created_at || o.date)).reduce((s, o) => s + (Number(o.total) || 0), 0);
      const pos = posOrders.filter(o => match(o.created_at || o.date)).reduce((s, o) => s + (Number(o.total) || 0), 0);
      const pre = preorders.filter(p => p.status === 'fulfilled' && match(p.date || p.created_at)).reduce((s, p) => s + (Number(p.total_amount) || 0), 0);
      const base = d.toLocaleString('en', { month: 'short' });
      const label = count > 12 ? `${base} '${String(yr).slice(2)}` : base;
      return { label, online, pos, pre, total: online + pos + pre };
    });
  }, [orders, preorders, posOrders, monthCount]);

  const maxVal = Math.max(...months.map(m => m.total), 1);
  const plotH = 160;
  const tickCount = 4;
  const ticks = Array.from({ length: tickCount + 1 }, (_, i) => Math.round((maxVal / tickCount) * (tickCount - i)));
  const showValues = typeof monthCount === 'number' && monthCount <= 12;
  const dense = months.length > 12;
  const labelEvery = months.length > 24 ? 3 : months.length > 12 ? 2 : 1;
  const minBarW = dense ? 28 : 36;
  const valuePad = showValues ? 18 : 0;
  const tooltipRoom = dense ? 72 : 0;

  return (
    <div className="mt-2 flex gap-2">
      {/* Y-axis */}
      <div className="relative shrink-0 w-10 text-right" style={{ height: tooltipRoom + valuePad + plotH + 20 }}>
        <div className="absolute left-0 right-0" style={{ top: tooltipRoom + valuePad, height: plotH }}>
          {ticks.map((t, i) => (
            <span
              key={i}
              className="absolute right-0 text-[9px] font-semibold text-slate-400 leading-none"
              style={{ top: `${(i / tickCount) * 100}%`, transform: 'translateY(-50%)' }}
            >
              {fmtShort(t)}
            </span>
          ))}
        </div>
      </div>

      {/* Scrollable plot */}
      <div className={`flex-1 ${dense ? 'overflow-x-auto' : ''}`}>
        <div className="relative" style={{ minWidth: months.length * (minBarW + (dense ? 4 : 6)), height: tooltipRoom + valuePad + plotH + 20 }}>
          {/* Gridlines */}
          <div className="absolute left-0 right-0" style={{ top: tooltipRoom + valuePad, height: plotH }}>
            {ticks.map((_, i) => (
              <div
                key={i}
                className={`absolute left-0 right-0 border-t ${i === ticks.length - 1 ? 'border-slate-200' : 'border-dashed border-slate-100'}`}
                style={{ top: `${(i / tickCount) * 100}%` }}
              />
            ))}
          </div>

          {/* Bars */}
          <div className="absolute left-0 right-0 flex items-end" style={{ top: tooltipRoom + valuePad, height: plotH, gap: dense ? 4 : 6 }}>
            {months.map((m, i) => {
              const h = (m.total / maxVal) * plotH;
              const isLast = i === months.length - 1;
              const frac = (v: number) => m.total > 0 ? (v / m.total) * 100 : 0;
              return (
                <div key={`${m.label}-${i}`} className="flex-1 flex flex-col items-center justify-end group relative" style={{ minWidth: minBarW, height: plotH }}>
                  {/* Tooltip */}
                  <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-[9px] rounded-lg px-2.5 py-2 opacity-0 group-hover:opacity-100 transition-opacity z-20 w-32 shadow-xl pointer-events-none">
                    <div className="font-bold mb-1 text-center">{m.label}</div>
                    {m.online > 0 && <div className="flex justify-between"><span className="text-blue-300">Online</span><span>{fmtNum(m.online)}</span></div>}
                    {m.pos > 0 && <div className="flex justify-between"><span className="text-emerald-300">POS</span><span>{fmtNum(m.pos)}</span></div>}
                    {m.pre > 0 && <div className="flex justify-between"><span className="text-purple-300">Pre</span><span>{fmtNum(m.pre)}</span></div>}
                    <div className="flex justify-between border-t border-slate-700 mt-1 pt-1 font-bold"><span>Total</span><span>{fmtNum(m.total)} DA</span></div>
                  </div>

                  {/* Value label */}
                  {showValues && m.total > 0 && (
                    <div className={`text-[8px] font-bold mb-1 leading-none ${isLast ? 'text-red-600' : 'text-slate-500'}`}>{fmtShort(m.total)}</div>
                  )}

                  {m.total === 0
                    ? <div className="w-full h-1 bg-slate-100 rounded-full" />
                    : (
                      <div className={`w-full flex flex-col overflow-hidden rounded-t-md ${isLast ? 'ring-2 ring-red-500 ring-offset-1' : ''}`} style={{ height: Math.max(h, 2) }}>
                        {m.pre > 0 && <div style={{ height: `${frac(m.pre)}%`, minHeight: 2 }} className="w-full bg-purple-400" />}
                        {m.pos > 0 && <div style={{ height: `${frac(m.pos)}%`, minHeight: 2 }} className="w-full bg-emerald-500" />}
                        {m.online > 0 && <div style={{ height: `${frac(m.online)}%`, minHeight: 2 }} className="w-full bg-blue-500" />}
                      </div>
                    )
                  }
                </div>
              );
            })}
          </div>

          {/* X labels */}
          <div className="absolute left-0 right-0 flex" style={{ top: tooltipRoom + valuePad + plotH + 4, gap: dense ? 4 : 6 }}>
            {months.map((m, i) => {
              const isLast = i === months.length - 1;
              const showLabel = i % labelEvery === 0 || isLast;
              return (
                <div key={`lbl-${i}`} className="flex-1 text-center" style={{ minWidth: minBarW }}>
                  <div className={`text-[9px] font-bold truncate ${isLast ? 'text-red-600' : 'text-slate-400'}`}>{showLabel ? m.label : ''}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------
// Main Dashboard
// ---------------------------------------------
export const DashboardPage: React.FC<DashboardPageProps> = ({
  orders, preorders, preorderItems, inventoryItems, products, expenses, eurRate,
  customers = [], lastSyncAt, onUpdateOrderStatus,
  promoCodes = [], deliveryPrices = [], bundleConfig = null, giftConfig = null, popups = [], onNavigate,
}) => {
  const [period, setPeriod] = useState<Period>('month');
  const [dashTab, setDashTab] = useState<'orders' | 'financial'>('orders');
  const [lowStockAll, setLowStockAll] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [sendingTelegram, setSendingTelegram] = useState(false);
  const [telegramSent, setTelegramSent] = useState(false);
  const [revenueMonths, setRevenueMonths] = useState<6 | 12 | 24 | 'all'>(6);

  useEffect(() => { const t = setTimeout(() => setLoaded(true), 80); return () => clearTimeout(t); }, []);

  // ── All orders sorted by date ──
  const rawAllOrders = useMemo(() => [...orders].sort((a, b) => getDateMs(b) - getDateMs(a)), [orders]);

  // ── Revenue-qualifying orders (delivered orders & paid POS sales, excluding unpaid/waiting/confirmed/canceled) ──
  const paidOrders = useMemo(() => {
    return orders.filter(o => 
      o.status === 'delivered' || 
      (isPosOrder(o) && o.status !== 'canceled' && o.status !== 'unpaid' && o.status !== 'waiting')
    );
  }, [orders]);
  
  const allOrders = useMemo(() => [...paidOrders].sort((a, b) => getDateMs(b) - getDateMs(a)), [paidOrders]);
  const posOrders = useMemo(() => allOrders.filter(isPosOrder), [allOrders]);
  const onlineOrders = useMemo(() => allOrders.filter(o => !isPosOrder(o)), [allOrders, posOrders]);

  // ── Today ──
  const todayOrders = rawAllOrders.filter(o => isToday(getDateMs(o)));
  const todayDeliveredOrders = allOrders.filter(o => isToday(getDateMs(o)));
  const todayRevenue = todayDeliveredOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const todayTopProd = useMemo(() => {
    const qty: Record<string, number> = {};
    todayOrders.forEach(o => (o.items || []).forEach(it => { const n = (it.name || it.product_name || ''); if (n) qty[n] = (qty[n] || 0) + (Number(it.qty) || 1); }));
    const top = Object.entries(qty).sort((a, b) => b[1] - a[1])[0];
    return top ? top[0] : null;
  }, [todayOrders]);

  // ── Week / period ──
  const weekOrders = rawAllOrders.filter(o => isInPeriod(getDateMs(o), 'week'));
  const prevWeekOrders = rawAllOrders.filter(o => isInPrevPeriod(getDateMs(o), 'week'));
  const weekTrend = weekOrders.length - prevWeekOrders.length;

  // ── Status counts (using rawAllOrders) ──
  const statusCounts = useMemo(() => ({
    waiting: rawAllOrders.filter(o => o.status === 'waiting').length,
    confirmed: rawAllOrders.filter(o => o.status === 'confirmed').length,
    delivered: rawAllOrders.filter(o => o.status === 'delivered').length,
    canceled: rawAllOrders.filter(o => o.status === 'canceled').length,
    shipping: rawAllOrders.filter(o => o.status === 'shipping').length,
    unpaid: rawAllOrders.filter(o => o.status === 'unpaid').length,
  }), [rawAllOrders]);
  const totalForBar = rawAllOrders.length || 1;

  // ── Delivery / cancel funnel (online orders only, terminal statuses) ──
  const funnelOrders = rawAllOrders.filter(o => !isPosOrder(o) && (o.status === 'delivered' || o.status === 'canceled'));
  const funnelDelivered = funnelOrders.filter(o => o.status === 'delivered').length;
  const funnelCanceled = funnelOrders.filter(o => o.status === 'canceled').length;
  const funnelTotal = funnelDelivered + funnelCanceled;
  const deliveryRate = funnelTotal > 0 ? (funnelDelivered / funnelTotal) * 100 : 0;
  const cancelRate = funnelTotal > 0 ? (funnelCanceled / funnelTotal) * 100 : 0;
  const avgOrderValue = allOrders.filter(o => o.status !== 'canceled').length > 0
    ? allOrders.filter(o => o.status !== 'canceled').reduce((s, o) => s + (Number(o.total) || 0), 0) / allOrders.filter(o => o.status !== 'canceled').length : 0;

  // ── Cancellation trend (this month vs prev month) ──
  const cancelThisMonth = allOrders.filter(o => isInPeriod(getDateMs(o), 'month') && o.status === 'canceled').length;
  const cancelPrevMonth = allOrders.filter(o => isInPrevPeriod(getDateMs(o), 'month') && o.status === 'canceled').length;

  // ── Repeat customer rate ──
  const repeatCustomerRate = useMemo(() => {
    const phoneCounts: Record<string, number> = {};
    allOrders.forEach(o => { const p = o.phone || ''; if (p) phoneCounts[p] = (phoneCounts[p] || 0) + 1; });
    const total = Object.keys(phoneCounts).length;
    if (total === 0) return 0;
    const repeats = Object.values(phoneCounts).filter(c => c > 1).length;
    return (repeats / total) * 100;
  }, [allOrders]);

  // ── Pre-order conversion ──
  const preConversion = preorders.length > 0 ? (preorders.filter(p => p.status === 'fulfilled').length / preorders.length) * 100 : 0;

  // ── Customer stats ──
  const weekAgoMs = Date.now() - 7 * 86400000;
  const monthAgoMs = Date.now() - 30 * 86400000;
  const newCustWeek = customers.filter(c => { try { return new Date(c.created_at || 0).getTime() >= weekAgoMs; } catch { return false; } }).length;
  const newCustMonth = customers.filter(c => { try { return new Date(c.created_at || 0).getTime() >= monthAgoMs; } catch { return false; } }).length;

  const activeProducts = products.filter(p => p.status === 'active' && !p.hidden).length;

  // ── Top products ──
  const topProducts = useMemo(() => {
    const qty: Record<string, number> = {};
    allOrders.forEach(o => (o.items || []).forEach(it => { const n = (it.name || it.product_name || 'Unknown').split(' (')[0].trim(); qty[n] = (qty[n] || 0) + (Number(it.qty) || 1); }));
    return Object.entries(qty).sort((a, b) => b[1] - a[1]).slice(0, 7);
  }, [allOrders]);
  const maxTopQty = topProducts.length ? topProducts[0][1] : 1;

  // ── Wilaya breakdown ──
  const wilayaStats = useMemo(() => {
    const map: Record<string, { orders: number; revenue: number }> = {};
    allOrders.forEach(o => {
      const w = (o.wilaya || 'Unknown').trim();
      if (!map[w]) map[w] = { orders: 0, revenue: 0 };
      map[w].orders++;
      map[w].revenue += Number(o.total) || 0;
    });
    return Object.entries(map).map(([name, v]) => ({ name, ...v })).sort((a, b) => b.orders - a.orders).slice(0, 8);
  }, [allOrders]);
  const maxWilayaOrders = wilayaStats.length ? wilayaStats[0].orders : 1;

  // ── Revenue by channel (period-filtered) ──
  const channelRevenue = useMemo(() => {
    const onlineRev = onlineOrders.filter(o => isInPeriod(getDateMs(o), period) && o.status !== 'canceled').reduce((s, o) => s + (Number(o.total) || 0), 0);
    const posRev = posOrders.filter(o => isInPeriod(getDateMs(o), period)).reduce((s, o) => s + (Number(o.total) || 0), 0);
    const preRev = preorders.filter(p => p.status === 'fulfilled' && isInPeriod(getDateMs(p), period)).reduce((s, p) => s + (Number(p.total_amount) || 0), 0);
    const total = onlineRev + posRev + preRev;
    return { online: onlineRev, pos: posRev, preorder: preRev, total };
  }, [allOrders, onlineOrders, posOrders, preorders, period]);

  // ── Financials (period-filtered) with accurate COGS + reconciling revenue split ──
  const { grossRevenue, totalCOGS, profitabilityRows, revenueSplit } = useMemo(() => {
    let rev = 0, cogs = 0, deliveryFees = 0, promoDiscounts = 0;
    const map: Record<string, { name: string; qty: number; revenue: number; cogs: number }> = {};
    const track = (name: string, qty: number, r: number, c: number) => {
      if (!map[name]) map[name] = { name, qty: 0, revenue: 0, cogs: 0 };
      map[name].qty += qty; map[name].revenue += r; map[name].cogs += c;
    };
    const getItemCOGS = (it: any) => {
      const resolved = resolveLineInventory(it, products, inventoryItems);
      if (resolved.inv) {
        const rate = Number(resolved.inv.rate) || eurRate || 280;
        const lc = ((Number(resolved.inv.price_eur) || 0) * rate + (Number(resolved.inv.delivery_dzd) || 0)) * (Number(it.qty) || 1);
        if (lc > 0) return lc;
      }
      if (resolved.product) {
        const v = resolved.variant;
        if (v && Number(v.cost) > 0) return Number(v.cost) * (Number(it.qty) || 1);
        if (v && v.cost_eur !== undefined && v.cost_eur !== null) return Number(v.cost_eur) * (eurRate || 280) * (Number(it.qty) || 1);
        if (Number(resolved.product.cost) > 0) return Number(resolved.product.cost) * (Number(it.qty) || 1);
      }
      return 0; // unknown -> caller applies estimate
    };
    const costFor = (it: any, lineRevenue: number) => {
      const c = getItemCOGS(it);
      return c > 0 ? c : lineRevenue * 0.65;
    };

    [...posOrders, ...onlineOrders].forEach(o => {
      if (!isInPeriod(getDateMs(o), period)) return;
      if (o.status === 'canceled') return;
      const r = Number(o.total) || 0; rev += r;
      deliveryFees += Number(o.delivery_cost || o.deliveryCost || 0) || 0;
      promoDiscounts += Number(o.promoDiscount || 0) || 0;
      const items = o.items || [];
      if (items.length > 0) {
        const irs = items.map(it => { const p = Number(it.price) || Number(it.unitPrice) || Number(it.unit_price) || 0; return p > 0 ? p * (Number(it.qty) || 1) : 0; });
        const grossIr = irs.reduce((s, x) => s + x, 0);
        items.forEach((it, i) => {
          const alloc = grossIr > 0 ? irs[i] * (r / grossIr) : r / items.length;
          const ic = costFor(it, alloc);
          cogs += ic;
          track(it.name || it.product_name || 'Item', Number(it.qty) || 1, alloc, ic);
        });
      } else { const c = r * 0.65; cogs += c; track(isPosOrder(o) ? 'POS Sale' : 'Online Order', 1, r, c); }
    });

    preorders.filter(p => p.status === 'fulfilled' && isInPeriod(getDateMs(p), period)).forEach(p => {
      const r = Number(p.total_amount) || 0; rev += r;
      const items = preorderItems.filter(x => x.pre_order_id === p.id);
      if (items.length > 0) {
        items.forEach((it: any) => { const ir = r / items.length; const ic = costFor(it, ir); cogs += ic; track(it.product_name || 'Pre-Order Item', Number(it.qty) || 1, ir, ic); });
      } else { const c = r * 0.65; cogs += c; track('Pre-Order', 1, r, c); }
    });

    return {
      grossRevenue: rev,
      totalCOGS: cogs,
      profitabilityRows: Object.values(map).sort((a, b) => (b.revenue - b.cogs) - (a.revenue - a.cogs)).slice(0, 10),
      revenueSplit: { product: rev - deliveryFees + promoDiscounts, delivery: deliveryFees, promo: promoDiscounts }
    };
  }, [posOrders, onlineOrders, preorders, preorderItems, products, inventoryItems, eurRate, period]);

  const netProductSales = grossRevenue - revenueSplit.delivery;
  const grossProfit = netProductSales - totalCOGS;
  const grossMarginPct = netProductSales > 0 ? (grossProfit / netProductSales) * 100 : 0;
  const opexPeriod = useMemo(() => expenses.filter(e => isInPeriod(getDateMs(e), period)), [expenses, period]);
  const opexPeriodDzdNative = opexPeriod.reduce((s, e) => s + ((e.currency || 'DZD') === 'EUR' ? 0 : Number(e.amount) || 0), 0);
  const opexPeriodEurNative = opexPeriod.reduce((s, e) => s + ((e.currency || 'DZD') === 'EUR' ? Number(e.amount) || 0 : 0), 0);
  const allTimeOpexDzdNative = expenses.reduce((s, e) => s + ((e.currency || 'DZD') === 'EUR' ? 0 : Number(e.amount) || 0), 0);
  const allTimeOpexEurNative = expenses.reduce((s, e) => s + ((e.currency || 'DZD') === 'EUR' ? Number(e.amount) || 0 : 0), 0);
  // Combined DZD-equivalent (EUR converted at current rate) — used only for the P&L math below.
  const opexPeriodDzd = opexPeriodDzdNative + opexPeriodEurNative * eurRate;
  const netProfit = grossProfit - opexPeriodDzd;
  const netMarginPct = netProductSales > 0 ? (netProfit / netProductSales) * 100 : 0;

  // ── Previous period revenue (for comparison) ──
  const prevPeriodRevenue = useMemo(() => {
    if (period === 'all') return 0;
    const ordRev = [...posOrders, ...onlineOrders]
      .filter(o => isInPrevPeriod(getDateMs(o), period) && o.status !== 'canceled')
      .reduce((s, o) => s + (Number(o.total) || 0), 0);
    const preRev = preorders
      .filter(p => p.status === 'fulfilled' && isInPrevPeriod(getDateMs(p), period))
      .reduce((s, p) => s + (Number(p.total_amount) || 0), 0);
    return ordRev + preRev;
  }, [posOrders, onlineOrders, preorders, period]);

  const prevPeriodOrders = useMemo(() => {
    if (period === 'all') return 0;
    return allOrders.filter(o => isInPrevPeriod(getDateMs(o), period)).length;
  }, [allOrders, period]);

  // ── Revenue Forecast (6 months → predict next) ──
  const monthlyRevenues = useMemo(() => {
    const now = new Date();
    const curYr = now.getFullYear(), curMo = now.getMonth();
    const daysInCurrentMonth = new Date(curYr, curMo + 1, 0).getDate();
    return Array.from({ length: 6 }, (_, i) => {
      const d = new Date(curYr, curMo - (5 - i), 1);
      const yr = d.getFullYear(), mo = d.getMonth();
      let val = allOrders
        .filter(o => { const dd = new Date(getDateMs(o)); return dd.getFullYear() === yr && dd.getMonth() === mo && o.status !== 'canceled'; })
        .reduce((s, o) => s + (Number(o.total) || 0), 0);
      // Pro-rate the partial current month so the trend isn't biased downward
      if (yr === curYr && mo === curMo && val > 0) {
        val = val * (daysInCurrentMonth / Math.max(now.getDate(), 1));
      }
      return val;
    });
  }, [allOrders]);
  const forecastNextMonth = linearForecast(monthlyRevenues);
  const forecastLabel = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1).toLocaleString('en', { month: 'long' });

  // ── Stock valuation ──
  const stockDzdRetail = inventoryItems.filter(i => i.type !== 'wholesale').reduce((s, i) => s + (Number(i.stock) || 0) * (Number(i.retail_dzd) || 0), 0);
  const stockDzdCostEur = inventoryItems.reduce((s, i) => s + (Number(i.stock) || 0) * (Number(i.price_eur) || 0), 0);
  const stockDzdCount = inventoryItems.reduce((s, i) => s + (Number(i.stock) || 0), 0);

  const stockEuRetail = inventoryItems.filter(i => i.type !== 'wholesale').reduce((s, i) => s + (Number(i.stock_eu) || 0) * (Number(i.retail_dzd) || 0), 0);
  const stockEuCostEur = inventoryItems.reduce((s, i) => s + (Number(i.stock_eu) || 0) * (Number(i.price_eur) || 0), 0);
  const stockEuCount = inventoryItems.reduce((s, i) => s + (Number(i.stock_eu) || 0), 0);

  // ── Sales velocity (units/day for last 30d, keyed by product name) ──
  const salesVelocity = useMemo(() => {
    const velocityMap: Record<string, number> = {};
    const cutoff = Date.now() - 30 * 86400000;
    allOrders.forEach(o => {
      if (getDateMs(o) < cutoff) return;
      (o.items || []).forEach(it => {
        const q = Number(it.qty) || 1;
        const resolved = resolveLineInventory(it, products, inventoryItems);
        const skuKey = resolved && resolved.sku ? String(resolved.sku).toLowerCase() : '';
        if (skuKey) velocityMap[skuKey] = (velocityMap[skuKey] || 0) + q;
        const n = (it.name || it.product_name || '').split(' (')[0].trim().toLowerCase();
        if (n) velocityMap[n] = (velocityMap[n] || 0) + q;
        const pid = it.productId || it.product_id || '';
        if (pid) velocityMap[pid.toLowerCase()] = (velocityMap[pid.toLowerCase()] || 0) + q;
      });
    });
    // Convert to daily rate
    return Object.fromEntries(Object.entries(velocityMap).map(([k, v]) => [k, v / 30]));
  }, [allOrders, products, inventoryItems]);

  // ── Low stock alerts (with velocity/days to stockout & reorder suggestion) ──
  const lowStockAlerts = useMemo(() => {
    const threshold = 2;
    const alerts: { name: string; sku: string; stock: number; daysLeft: number | null; suggested: number | null }[] = [];
    const seen = new Set<string>();

    const getVelocity = (name: string, sku: string): number =>
      (sku && salesVelocity[String(sku).toLowerCase()]) || salesVelocity[name?.toLowerCase()] || 0;
    const getDays = (name: string, sku: string, stock: number): number | null => {
      const dailyRate = getVelocity(name, sku);
      return dailyRate > 0 ? Math.floor(stock / dailyRate) : null;
    };
    const getSuggestion = (name: string, sku: string): number | null => {
      const dailyRate = getVelocity(name, sku);
      return dailyRate > 0 ? Math.max(1, Math.ceil(dailyRate * 14)) : null;
    };

    inventoryItems.forEach(inv => {
      if (inv.type === 'snack' || inv.type === 'wholesale') return;
      const stock = Number(inv.stock) || 0;
      if (stock <= threshold && !seen.has(inv.id)) {
        seen.add(inv.id);
        const label = `${inv.brand ? inv.brand + ' – ' : ''}${inv.name}${inv.variant_spec ? ' (' + inv.variant_spec + ')' : ''}`;
        alerts.push({ name: label, sku: inv.id, stock, daysLeft: getDays(inv.name, inv.id, stock), suggested: getSuggestion(inv.name, inv.id) });
      }
    });

    products.forEach(p => {
      if (p.status !== 'active') return;
      (p.variants || []).forEach((v: any, vi: number) => {
        const vLabel = v.weight ? `${v.weight}${v.unit || ''}` : `V${vi + 1}`;
        const baseName = `${p.brand ? p.brand + ' – ' : ''}${p.name}`;
        if (v.flavorStock && Object.keys(v.flavorStock).length > 0) {
          Object.entries(v.flavorStock).forEach(([flavor, stock]) => {
            const s = stock as number;
            if (s <= threshold) {
              const key = `${p.id}-${vi}-${flavor}`;
              if (!seen.has(key)) { seen.add(key); alerts.push({ name: `${baseName} (${vLabel} – ${flavor})`, sku: v.sku || p.id, stock: s, daysLeft: getDays(p.name, v.sku || p.id, s), suggested: getSuggestion(p.name, v.sku || p.id) }); }
            }
          });
        } else {
          const s = Number(v.stock) || 0;
          if (s <= threshold) {
            const key = v.sku || `${p.id}-${vi}`;
            if (!seen.has(key)) { seen.add(key); alerts.push({ name: `${baseName} (${vLabel})`, sku: v.sku || p.id, stock: s, daysLeft: getDays(p.name, v.sku || p.id, s), suggested: getSuggestion(p.name, v.sku || p.id) }); }
          }
        }
      });
    });

    return alerts.sort((a, b) => {
      if (a.daysLeft !== null && b.daysLeft !== null) return a.daysLeft - b.daysLeft;
      if (a.daysLeft !== null) return -1;
      if (b.daysLeft !== null) return 1;
      return a.stock - b.stock;
    });
  }, [inventoryItems, products, salesVelocity]);

  // ── Expiring soon inventory (best-before within 60 days or already expired) ──
  const expiringSoon = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return inventoryItems
      .filter(i => !i.is_archived && i.best_before && (Number(i.stock) || 0) > 0)
      .map(i => {
        const d = new Date(`${i.best_before}T00:00:00`);
        const days = isNaN(d.getTime()) ? null : Math.round((d.getTime() - today.getTime()) / 86400000);
        return { item: i, days };
      })
      .filter(x => x.days !== null && x.days <= 60)
      .sort((a, b) => (a.days as number) - (b.days as number));
  }, [inventoryItems]);

  // ── Cross-module "everything" overview ──
  const unpaidOrdersList = useMemo(() => rawAllOrders.filter(o => o.status === 'unpaid'), [rawAllOrders]);
  const unpaidTotal = useMemo(() => unpaidOrdersList.reduce((s, o) => s + (Number(o.total) || 0), 0), [unpaidOrdersList]);

  const preorderStats = useMemo(() => {
    const pending = preorders.filter(p => p.status === 'pending').length;
    const fulfilled = preorders.filter(p => p.status === 'fulfilled').length;
    const canceled = preorders.filter(p => p.status === 'cancelled').length;
    const pendingValue = preorders.filter(p => p.status === 'pending').reduce((s, p) => s + (Number(p.total_amount) || 0), 0);
    const oldestPending = [...preorders].filter(p => p.status === 'pending').sort((a, b) => getDateMs(a) - getDateMs(b))[0] || null;
    return { pending, fulfilled, canceled, pendingValue, oldestPending };
  }, [preorders]);

  const promoStats = useMemo(() => {
    const now = Date.now();
    const active = promoCodes.filter(p => p.status === 'active').length;
    const inactive = promoCodes.filter(p => p.status !== 'active').length;
    const expired = promoCodes.filter(p => {
      if (!p.expiry) return false;
      const t = new Date(p.expiry).getTime();
      return Number.isFinite(t) && t < now;
    }).length;
    const totalUses = promoCodes.reduce((s, p) => s + (Number(p.uses) || 0), 0);
    return { total: promoCodes.length, active, inactive, expired, totalUses };
  }, [promoCodes]);

  const popupStats = useMemo(() => {
    const now = Date.now();
    const active = popups.filter(p => {
      if (!p.enabled) return false;
      const start = p.start_at ? new Date(p.start_at).getTime() : NaN;
      const end = p.end_at ? new Date(p.end_at).getTime() : NaN;
      if (Number.isFinite(start) && start > now) return false;
      if (Number.isFinite(end) && end < now) return false;
      return true;
    }).length;
    return { total: popups.length, active, disabled: popups.filter(p => !p.enabled).length };
  }, [popups]);

  const deliveryStats = useMemo(() => {
    const total = deliveryPrices.length;
    const hidden = deliveryPrices.filter(d => d.is_hidden).length;
    const visible = total - hidden;
    const missingRates = deliveryPrices.filter(d => (Number(d.home_price) || 0) <= 0 && (Number(d.office_price) || 0) <= 0).length;
    return { total, visible, hidden, missingRates };
  }, [deliveryPrices]);

  const giftEnabled = !!(giftConfig && (giftConfig.enabled === true || giftConfig.enabled === 'true'));
  const bundleConfigured = !!(bundleConfig && (bundleConfig.bundleId || bundleConfig.titleEn || bundleConfig.titleFr || bundleConfig.titleAr));
  const outOfStockCount = useMemo(() => lowStockAlerts.filter(a => a.stock === 0).length, [lowStockAlerts]);
  const hiddenProducts = useMemo(() => products.filter(p => p.hidden || p.status !== 'active').length, [products]);
  const waitingOver48 = useMemo(() => rawAllOrders.filter(o => o.status === 'waiting' && (Date.now() - getDateMs(o)) > 48 * 3600000).length, [rawAllOrders]);

  const recentActivity = useMemo(() => {
    const items: { id: string; type: 'order' | 'preorder' | 'expense'; title: string; sub: string; amount: number; dateMs: number; status?: string; tab: TabType }[] = [];
    rawAllOrders.slice(0, 8).forEach(o => {
      const name = `${o.first_name || o.firstName || ''} ${o.last_name || o.lastName || ''}`.trim() || 'Order';
      items.push({ id: `o-${o.id}`, type: 'order', title: name, sub: `${(o.items || []).length} item(s)`, amount: Number(o.total) || 0, dateMs: getDateMs(o), status: o.status, tab: 'orders' });
    });
    preorders.slice(0, 5).forEach(p => {
      const name = (p.customer_name || 'Pre-order').trim();
      const lineItems = preorderItems.filter(x => x.pre_order_id === p.id);
      const sub = lineItems.length > 0
        ? lineItems.map((x: any) => x.product_name || x.name).filter(Boolean).join(', ').slice(0, 60)
        : (p.notes || 'Pre-order');
      items.push({ id: `p-${p.id}`, type: 'preorder', title: name, sub: sub || 'Pre-order', amount: Number(p.total_amount) || 0, dateMs: getDateMs(p), status: p.status, tab: 'preorders' });
    });
    expenses.slice(0, 5).forEach(e => {
      items.push({ id: `e-${e.id}`, type: 'expense', title: e.description || 'Expense', sub: e.category || (e.currency || 'DZD'), amount: Number(e.amount) || 0, dateMs: getDateMs(e), status: e.currency || 'DZD', tab: 'expenses' });
    });
    return items.sort((a, b) => b.dateMs - a.dateMs).slice(0, 10);
  }, [rawAllOrders, preorders, preorderItems, expenses]);

  const go = (tab: TabType) => { if (onNavigate) onNavigate(tab); };

  // ── Pipeline & velocity (7-day revenue + waiting backlog) ──
  const sevenDayRevenue = useMemo(() => {
    const days: { label: string; rev: number }[] = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      const end = start + 86400000;
      const rev = allOrders.filter(o => { const ms = getDateMs(o); return ms >= start && ms < end; }).reduce((s, o) => s + (Number(o.total) || 0), 0);
      days.push({ label: d.toLocaleDateString('en', { weekday: 'short' }), rev });
    }
    return days;
  }, [allOrders]);

  const waitingPipeline = useMemo(() => {
    const ws = rawAllOrders.filter(o => o.status === 'waiting');
    const sorted = [...ws].sort((a, b) => getDateMs(a) - getDateMs(b));
    const oldest = sorted[0] || null;
    const over48 = ws.filter(o => (Date.now() - getDateMs(o)) > 48 * 3600000).length;
    return { count: ws.length, over48, oldest };
  }, [rawAllOrders]);

  const max7dRev = Math.max(...sevenDayRevenue.map(d => d.rev), 1);

  // ── Quick confirm order ──
  const handleQuickConfirm = useCallback(async (orderId: string) => {
    if (!onUpdateOrderStatus) return;
    setConfirmingId(orderId);
    await onUpdateOrderStatus(orderId, 'confirmed');
    setConfirmingId(null);
  }, [onUpdateOrderStatus]);

  // ── PDF Export ──
  const handlePrint = () => { window.print(); };

  const periodLabel = period === 'week' ? 'This Week' : period === 'month' ? 'This Month' : 'All Time';
  const statusColor: Record<string, string> = { waiting: '#f59e0b', confirmed: '#10b981', delivered: '#3b82f6', canceled: '#ef4444', shipping: '#a855f7', unpaid: '#f43f5e' };
  const statusBadge: Record<string, string> = { delivered: 'bg-blue-100 text-blue-700', confirmed: 'bg-emerald-100 text-emerald-700', canceled: 'bg-red-100 text-red-700', waiting: 'bg-amber-100 text-amber-700', shipping: 'bg-violet-100 text-violet-700', unpaid: 'bg-rose-100 text-rose-700' };

  // ── Skeleton ──
  if (!loaded) {
    return (
      <div className="space-y-6">
        <div className="h-8 bg-slate-200 rounded-xl w-72 animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[...Array(4)].map((_, i) => <div key={i} className="h-28 bg-slate-200 rounded-2xl animate-pulse" />)}</div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[...Array(4)].map((_, i) => <div key={i} className="h-28 bg-slate-200 rounded-2xl animate-pulse" />)}</div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">{[...Array(3)].map((_, i) => <div key={i} className="h-64 bg-slate-200 rounded-2xl animate-pulse" />)}</div>
      </div>
    );
  }

  return (
    <div className="space-y-6 print:space-y-4">

      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Business Overview</h1>
          <p className="text-xs text-slate-500 mt-0.5">Live analytics · inventory · financial intelligence</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap self-start sm:self-auto">
          {lastSyncAt && (
            <span className="text-[10px] text-slate-400 font-semibold flex items-center gap-1 bg-white border border-slate-200 px-2 py-1.5 rounded-xl">
              <RefreshCw className="w-3 h-3" /> Updated {new Date(lastSyncAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
          {/* Period filter */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
            {(['week', 'month', 'all'] as Period[]).map(p => (
              <button key={p} onClick={() => setPeriod(p)}
                className={`px-3 py-1.5 rounded-lg transition-all ${period === p ? 'bg-white text-red-700 shadow-sm font-bold' : 'text-slate-500 hover:text-slate-700'}`}>
                {p === 'week' ? 'Week' : p === 'month' ? 'Month' : 'All'}
              </button>
            ))}
          </div>
          {/* Telegram Daily Summary Trigger */}
          <button
            type="button"
            onClick={async () => {
              try {
                setSendingTelegram(true);
                const r = await fetch('/api/cron/daily-summary', { headers: getAdminAuthHeaders() });
                if (isAdminAuthError(r.status)) {
                  clearAdminSession();
                  alert("Session expired. Please sign in again.");
                  return;
                }
                const data = await r.json();
                if (data.success) {
                  setTelegramSent(true);
                  setTimeout(() => setTelegramSent(false), 3000);
                } else {
                  alert("Failed to send report: " + (data.error || "Unknown error"));
                }
              } catch (e) {
                alert("Failed to send report to Telegram");
              } finally {
                setSendingTelegram(false);
              }
            }}
            disabled={sendingTelegram}
            className="flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-amber-700 bg-white border border-slate-200 px-3 py-1.5 rounded-xl hover:shadow-sm transition-all cursor-pointer disabled:opacity-50"
            title="Send live daily business summary notification to Telegram channel"
          >
            {sendingTelegram ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-600" />
            ) : telegramSent ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Zap className="w-3.5 h-3.5 text-amber-500 fill-amber-500/20" />
            )}
            <span>{sendingTelegram ? "Sending..." : telegramSent ? "Sent to Telegram!" : "Telegram Summary"}</span>
          </button>
          {/* PDF Export */}
          <button onClick={handlePrint}
            className="flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 bg-white border border-slate-200 px-3 py-1.5 rounded-xl hover:shadow-sm transition-all">
            <Printer className="w-3.5 h-3.5" /> Export PDF
          </button>
        </div>
      </div>

      {/* ── Today's Summary Banner ── */}
      <div className="bg-gradient-to-r from-slate-900 to-slate-800 rounded-2xl p-4 text-white flex flex-wrap items-center gap-4 print:hidden">
        <Activity className="w-5 h-5 text-red-400 shrink-0" />
        <div className="flex flex-wrap gap-6 text-sm">
          <div>
            <span className="text-slate-400 text-xs font-medium">Today's Orders</span>
            <div className="font-black text-xl leading-tight">{todayOrders.length}</div>
          </div>
          <div>
            <span className="text-slate-400 text-xs font-medium">Today's Revenue</span>
            <div className="font-black text-xl leading-tight">{fmtNum(todayRevenue)} <span className="text-xs text-slate-400">DA</span></div>
          </div>
          {todayTopProd && (
            <div>
              <span className="text-slate-400 text-xs font-medium">Top Product Today</span>
              <div className="font-bold text-sm leading-tight text-emerald-400 truncate max-w-xs">{todayTopProd}</div>
            </div>
          )}
          <div>
            <span className="text-slate-400 text-xs font-medium">Waiting Now</span>
            <div className="font-black text-xl leading-tight text-amber-400">{statusCounts.waiting}</div>
          </div>
        </div>
      </div>

      {/* ── Needs Attention / Command Center ── */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2"><Activity className="w-4 h-4 text-red-600" /> Command Center</h2>
            <p className="text-[11px] text-slate-500 mt-0.5">Everything that needs your attention across the panel.</p>
          </div>
          <div className="text-[10px] font-semibold text-slate-400 bg-slate-50 border border-slate-200 px-2.5 py-1 rounded-lg">Tap a card to open</div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5">
          {[
            { label: 'Waiting Orders', value: statusCounts.waiting, sub: waitingOver48 > 0 ? `${waitingOver48} over 48h` : 'Need confirmation', tab: 'orders' as TabType, tone: statusCounts.waiting > 0 ? 'amber' : 'green', icon: <Clock className="w-4 h-4" /> },
            { label: 'Unpaid / Credit', value: unpaidOrdersList.length, sub: `${fmtNum(unpaidTotal)} DA`, tab: 'unpaid' as TabType, tone: unpaidOrdersList.length > 0 ? 'rose' : 'green', icon: <CreditCard className="w-4 h-4" /> },
            { label: 'Pre-orders Pending', value: preorderStats.pending, sub: `${fmtNum(preorderStats.pendingValue)} DA pending`, tab: 'preorders' as TabType, tone: preorderStats.pending > 0 ? 'amber' : 'green', icon: <Clock className="w-4 h-4" /> },
            { label: 'Low / Out Stock', value: lowStockAlerts.length, sub: `${outOfStockCount} out of stock`, tab: 'inventory' as TabType, tone: outOfStockCount > 0 ? 'rose' : lowStockAlerts.length > 0 ? 'amber' : 'green', icon: <AlertTriangle className="w-4 h-4" /> },
            { label: 'Expiring Soon', value: expiringSoon.length, sub: 'Within 60 days', tab: 'inventory' as TabType, tone: expiringSoon.length > 0 ? 'rose' : 'green', icon: <AlertTriangle className="w-4 h-4" /> },
            { label: 'Canceled (Week)', value: rawAllOrders.filter(o => isInPeriod(getDateMs(o), 'week') && o.status === 'canceled').length, sub: `${fmtPct(cancelRate)} cancel rate`, tab: 'orders' as TabType, tone: cancelRate > 15 ? 'rose' : cancelRate > 8 ? 'amber' : 'slate', icon: <ArrowDown className="w-4 h-4" /> },
          ].map((card) => {
            const tone = card.tone === 'rose'
              ? 'border-rose-200 bg-rose-50/70 text-rose-700'
              : card.tone === 'amber'
              ? 'border-amber-200 bg-amber-50/70 text-amber-700'
              : card.tone === 'green'
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-700'
              : 'border-slate-200 bg-slate-50/70 text-slate-700';
            const valueTone = card.tone === 'rose' ? 'text-rose-700' : card.tone === 'amber' ? 'text-amber-700' : card.tone === 'green' ? 'text-emerald-700' : 'text-slate-900';
            return (
              <button
                key={card.label}
                type="button"
                onClick={() => go(card.tab)}
                className={`text-left rounded-2xl border p-3 transition-all hover:shadow-sm hover:-translate-y-0.5 active:scale-[0.99] min-h-[96px] ${tone}`}
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider leading-tight">{card.label}</span>
                  <span className="shrink-0 opacity-80">{card.icon}</span>
                </div>
                <div className={`text-2xl font-black leading-none ${valueTone}`}>{card.value}</div>
                <div className="text-[10px] mt-2 font-semibold opacity-80 leading-snug">{card.sub}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Module Overview (everything on the panel) ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
        <button type="button" onClick={() => go('preorders')} className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm text-left hover:shadow-md transition-all">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2"><div className="p-2 rounded-xl bg-violet-50 text-violet-600"><Clock className="w-4 h-4" /></div><span className="text-sm font-bold text-slate-900">Pre-orders</span></div>
            <ArrowRight className="w-4 h-4 text-slate-300" />
          </div>
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="bg-amber-50 rounded-xl p-2"><div className="font-black text-amber-700 text-lg leading-none">{preorderStats.pending}</div><div className="text-amber-700/80 font-semibold mt-1">Pending</div></div>
            <div className="bg-emerald-50 rounded-xl p-2"><div className="font-black text-emerald-700 text-lg leading-none">{preorderStats.fulfilled}</div><div className="text-emerald-700/80 font-semibold mt-1">Fulfilled</div></div>
          </div>
          <div className="mt-3 text-[10px] text-slate-500 font-medium">Canceled: {preorderStats.canceled} · Pending value: {fmtNum(preorderStats.pendingValue)} DA</div>
        </button>

        <button type="button" onClick={() => go('unpaid')} className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm text-left hover:shadow-md transition-all">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2"><div className="p-2 rounded-xl bg-rose-50 text-rose-600"><CreditCard className="w-4 h-4" /></div><span className="text-sm font-bold text-slate-900">Unpaid / Credit</span></div>
            <ArrowRight className="w-4 h-4 text-slate-300" />
          </div>
          <div className="text-2xl font-black text-rose-600">{fmtNum(unpaidTotal)} <span className="text-xs font-bold text-slate-400">DA</span></div>
          <div className="mt-2 text-[11px] text-slate-500 font-medium">{unpaidOrdersList.length} unpaid order{unpaidOrdersList.length === 1 ? '' : 's'} need follow-up.</div>
          <div className="mt-3 h-2 bg-slate-100 rounded-full overflow-hidden"><div className="h-full bg-rose-500 rounded-full" style={{ width: `${rawAllOrders.length > 0 ? Math.min((unpaidOrdersList.length / rawAllOrders.length) * 100, 100) : 0}%` }} /></div>
        </button>

        <button type="button" onClick={() => go('inventory')} className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm text-left hover:shadow-md transition-all">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2"><div className="p-2 rounded-xl bg-purple-50 text-purple-600"><Boxes className="w-4 h-4" /></div><span className="text-sm font-bold text-slate-900">Inventory Health</span></div>
            <ArrowRight className="w-4 h-4 text-slate-300" />
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="bg-slate-50 rounded-xl p-2"><div className="text-lg font-black text-slate-900">{inventoryItems.length}</div><div className="text-[9px] font-bold text-slate-500 uppercase">SKUs</div></div>
            <div className="bg-amber-50 rounded-xl p-2"><div className="text-lg font-black text-amber-700">{lowStockAlerts.length}</div><div className="text-[9px] font-bold text-amber-700/80 uppercase">Low</div></div>
            <div className="bg-rose-50 rounded-xl p-2"><div className="text-lg font-black text-rose-700">{outOfStockCount}</div><div className="text-[9px] font-bold text-rose-700/80 uppercase">Out</div></div>
          </div>
          <div className="mt-3 text-[10px] text-slate-500 font-medium">Expiring soon: {expiringSoon.length} · EU units: {stockEuCount} · DZ units: {stockDzdCount}</div>
        </button>

        <button type="button" onClick={() => go('products')} className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm text-left hover:shadow-md transition-all">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2"><div className="p-2 rounded-xl bg-indigo-50 text-indigo-600"><Package className="w-4 h-4" /></div><span className="text-sm font-bold text-slate-900">Catalog</span></div>
            <ArrowRight className="w-4 h-4 text-slate-300" />
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="bg-slate-50 rounded-xl p-2"><div className="text-lg font-black text-slate-900">{products.length}</div><div className="text-[9px] font-bold text-slate-500 uppercase">Total</div></div>
            <div className="bg-emerald-50 rounded-xl p-2"><div className="text-lg font-black text-emerald-700">{activeProducts}</div><div className="text-[9px] font-bold text-emerald-700/80 uppercase">Active</div></div>
            <div className="bg-slate-100 rounded-xl p-2"><div className="text-lg font-black text-slate-700">{hiddenProducts}</div><div className="text-[9px] font-bold text-slate-500 uppercase">Hidden</div></div>
          </div>
          <div className="mt-3 text-[10px] text-slate-500 font-medium">POS sales: {posOrders.length} · Repeat customers: {fmtPct(repeatCustomerRate)}</div>
        </button>
      </div>

      {/* ── Storefront / Promo / Delivery / Activity ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2"><Tag className="w-4 h-4 text-red-600" /> Storefront & Promos</h3>
            <button type="button" onClick={() => go('promos')} className="text-[10px] font-bold text-slate-400 hover:text-red-600">Open</button>
          </div>
          <div className="space-y-2.5">
            <button type="button" onClick={() => go('promos')} className="w-full flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 hover:bg-slate-100 transition-colors text-left">
              <div className="flex items-center gap-2 min-w-0"><Tag className="w-4 h-4 text-slate-500 shrink-0" /><div className="min-w-0"><div className="text-xs font-bold text-slate-800">Promo codes</div><div className="text-[10px] text-slate-500">{promoStats.active} active · {promoStats.expired} expired · {promoStats.totalUses} uses</div></div></div>
              <span className="text-xs font-black text-slate-900">{promoStats.total}</span>
            </button>
            <button type="button" onClick={() => go('gift')} className="w-full flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 hover:bg-slate-100 transition-colors text-left">
              <div className="flex items-center gap-2 min-w-0"><Gift className="w-4 h-4 text-slate-500 shrink-0" /><div className="min-w-0"><div className="text-xs font-bold text-slate-800">Free gift</div><div className="text-[10px] text-slate-500">{giftEnabled ? 'Enabled for storefront' : 'Disabled'}</div></div></div>
              <span className={`text-[10px] font-bold px-2 py-1 rounded-full ${giftEnabled ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'}`}>{giftEnabled ? 'ON' : 'OFF'}</span>
            </button>
            <button type="button" onClick={() => go('bundle')} className="w-full flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 hover:bg-slate-100 transition-colors text-left">
              <div className="flex items-center gap-2 min-w-0"><Package className="w-4 h-4 text-slate-500 shrink-0" /><div className="min-w-0"><div className="text-xs font-bold text-slate-800">Featured bundle</div><div className="text-[10px] text-slate-500">{bundleConfigured ? `Product: ${bundleConfig?.bundleId || 'set'}` : 'Not configured'}</div></div></div>
              <span className={`text-[10px] font-bold px-2 py-1 rounded-full ${bundleConfigured ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{bundleConfigured ? 'READY' : 'SETUP'}</span>
            </button>
            <button type="button" onClick={() => go('popups')} className="w-full flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 hover:bg-slate-100 transition-colors text-left">
              <div className="flex items-center gap-2 min-w-0"><Megaphone className="w-4 h-4 text-slate-500 shrink-0" /><div className="min-w-0"><div className="text-xs font-bold text-slate-800">Popups</div><div className="text-[10px] text-slate-500">{popupStats.active} active now · {popupStats.disabled} disabled</div></div></div>
              <span className="text-xs font-black text-slate-900">{popupStats.total}</span>
            </button>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2"><Truck className="w-4 h-4 text-red-600" /> Delivery & Ops</h3>
            <button type="button" onClick={() => go('delivery')} className="text-[10px] font-bold text-slate-400 hover:text-red-600">Open</button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-slate-50 rounded-xl p-3"><div className="text-xl font-black text-slate-900">{deliveryStats.visible}</div><div className="text-[10px] font-semibold text-slate-500 mt-1">Visible wilayas</div></div>
            <div className="bg-slate-50 rounded-xl p-3"><div className="text-xl font-black text-slate-900">{deliveryStats.hidden}</div><div className="text-[10px] font-semibold text-slate-500 mt-1">Hidden wilayas</div></div>
            <div className="bg-amber-50 rounded-xl p-3"><div className="text-xl font-black text-amber-700">{deliveryStats.missingRates}</div><div className="text-[10px] font-semibold text-amber-700/80 mt-1">Missing rates</div></div>
            <div className="bg-blue-50 rounded-xl p-3"><div className="text-xl font-black text-blue-700">{statusCounts.shipping}</div><div className="text-[10px] font-semibold text-blue-700/80 mt-1">Shipping now</div></div>
          </div>
          <div className="space-y-2 text-[11px]">
            <div className="flex items-center justify-between py-2 border-b border-slate-100"><span className="text-slate-500">Waiting orders</span><span className="font-bold text-slate-900">{statusCounts.waiting}</span></div>
            <div className="flex items-center justify-between py-2 border-b border-slate-100"><span className="text-slate-500">Confirmed / Shipping</span><span className="font-bold text-slate-900">{statusCounts.confirmed + statusCounts.shipping}</span></div>
            <div className="flex items-center justify-between py-2 border-b border-slate-100"><span className="text-slate-500">Delivered (all time)</span><span className="font-bold text-emerald-700">{statusCounts.delivered}</span></div>
            <div className="flex items-center justify-between py-2"><span className="text-slate-500">POS orders</span><span className="font-bold text-slate-900">{posOrders.length}</span></div>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2"><Activity className="w-4 h-4 text-red-600" /> Recent Activity</h3>
            <span className="text-[10px] text-slate-400 font-medium">Latest updates</span>
          </div>
          <div className="space-y-2 max-h-[320px] overflow-y-auto thin-scrollbar pr-1">
            {recentActivity.length === 0 ? (
              <div className="text-xs text-slate-400 text-center py-8">No recent activity.</div>
            ) : recentActivity.map(item => {
              const tone = item.type === 'expense' ? 'bg-rose-50 text-rose-700' : item.type === 'preorder' ? 'bg-violet-50 text-violet-700' : 'bg-blue-50 text-blue-700';
              const label = item.type === 'expense' ? 'Expense' : item.type === 'preorder' ? 'Pre-order' : 'Order';
              const dateStr = item.dateMs ? new Date(item.dateMs).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }) : '—';
              return (
                <button key={item.id} type="button" onClick={() => go(item.tab)} className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-slate-50 transition-colors text-left">
                  <span className={`text-[9px] font-bold px-2 py-1 rounded-full shrink-0 ${tone}`}>{label}</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-800 truncate">{item.title}</div>
                    <div className="text-[10px] text-slate-400 truncate">{item.sub}{item.status ? ` · ${item.status}` : ''}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[11px] font-bold text-slate-900">{fmtNum(item.amount)} {item.type === 'expense' && item.status === 'EUR' ? '€' : 'DA'}</div>
                    <div className="text-[9px] text-slate-400">{dateStr}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Order KPI Cards ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Revenue Orders', value: allOrders.length, prevValue: prevPeriodOrders, sub: `${weekOrders.length} this week (all statuses)`, accent: 'text-blue-600 bg-blue-50', icon: <ShoppingCart className="w-4 h-4" /> },
          { label: 'Avg. Order Value', value: avgOrderValue, prevValue: 0, sub: 'per order (excl. canceled)', accent: 'text-emerald-600 bg-emerald-50', icon: <TrendingUp className="w-4 h-4" />, suffix: ' DA' },
          { label: 'Delivery Rate', value: deliveryRate, prevValue: 0, sub: `${statusCounts.delivered} delivered`, accent: 'text-violet-600 bg-violet-50', icon: <CheckCircle className="w-4 h-4" />, decimals: 1, suffix: '%' },
          { label: 'This Week', value: weekOrders.length, prevValue: prevWeekOrders.length, sub: weekTrend !== 0 ? `${weekTrend > 0 ? '↑' : '↓'} ${Math.abs(weekTrend)} vs prev week` : '= same as prev week', accent: weekTrend >= 0 ? 'text-amber-600 bg-amber-50' : 'text-rose-600 bg-rose-50', icon: weekTrend >= 0 ? <ArrowUp className="w-4 h-4" /> : <ArrowDown className="w-4 h-4" /> },
        ].map(({ label, value, prevValue, sub, accent, icon, suffix = '', decimals = 0 }) => (
          <div key={label} className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm transition-all duration-200 hover:shadow-md hover:-translate-y-0.5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{label}</span>
              <div className="flex items-center gap-1.5">
                {period !== 'all' && prevValue > 0 && <DeltaBadge current={value} previous={prevValue} />}
                <div className={`p-2 rounded-xl ${accent}`}>{icon}</div>
              </div>
            </div>
            <div className="text-3xl font-black text-slate-900 leading-tight">
              <AnimatedCounter value={value} decimals={decimals} />{suffix && <span className="text-lg font-bold text-slate-400 ml-1">{suffix}</span>}
            </div>
            <div className="text-[10px] text-slate-500 mt-1 font-medium">{sub}</div>
          </div>
        ))}
      </div>

      {/* ── Financial KPI Cards ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm transition-all duration-200 hover:shadow-md hover:-translate-y-0.5">
          <div className="flex justify-between items-start mb-2">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Gross Revenue</span>
            {period !== 'all' && <DeltaBadge current={grossRevenue} previous={prevPeriodRevenue} />}
          </div>
          <div className="text-xl font-black text-slate-900"><AnimatedCounter value={grossRevenue} /> <span className="text-xs font-bold text-slate-400 ml-0.5">DA</span></div>
          <div className="text-[10px] text-slate-500 mt-1 font-medium">{periodLabel}</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm transition-all duration-200 hover:shadow-md hover:-translate-y-0.5">
          <div className="flex justify-between items-start mb-2">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Gross Profit</span>
            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${grossProfit >= 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>{fmtPct(grossMarginPct)}</span>
          </div>
          <div className={`text-xl font-black ${grossProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{grossProfit >= 0 ? '+' : '-'}<AnimatedCounter value={Math.abs(grossProfit)} /> <span className="text-xs font-bold text-slate-400 ml-0.5">DA</span></div>
          <div className="text-[10px] text-slate-500 mt-1 font-medium">Net Product Sales - landed COGS</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm transition-all duration-200 hover:shadow-md hover:-translate-y-0.5">
          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">OPEX</div>
          <div className="flex items-baseline gap-x-3 flex-wrap">
            <span className="text-xl font-black text-rose-600">-<AnimatedCounter value={opexPeriodDzdNative} /> <span className="text-xs font-bold text-slate-400 ml-0.5">DA</span></span>
            <span className="text-lg font-black text-rose-500">-€ <AnimatedCounter value={opexPeriodEurNative} /></span>
          </div>
          <div className="text-[10px] text-slate-500 mt-1 font-medium">{periodLabel} · all-time: {fmtNum(allTimeOpexDzdNative)} DA + € {fmtEur(allTimeOpexEurNative)}</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm transition-all duration-200 hover:shadow-md hover:-translate-y-0.5">
          <div className="flex justify-between items-start mb-2">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Net Profit</span>
            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full ${netProfit >= 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>{fmtPct(netMarginPct)}</span>
          </div>
          <div className={`text-xl font-black ${netProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{netProfit >= 0 ? '+' : '-'}<AnimatedCounter value={Math.abs(netProfit)} /> <span className="text-xs font-bold text-slate-400 ml-0.5">DA</span></div>
          <div className="text-[10px] text-slate-500 mt-1 font-medium">Gross profit – OPEX</div>
        </div>
      </div>

      {/* ── Stats row: Customers, Products, POS, Repeat rate ── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Customers', value: customers.length, sub: `+${newCustMonth} mo · +${newCustWeek} wk`, icon: <Users className="w-4 h-4 text-sky-600" />, bg: 'bg-sky-50' },
          { label: 'Active Products', value: activeProducts, sub: `${products.length} total in catalog`, icon: <Package className="w-4 h-4 text-indigo-600" />, bg: 'bg-indigo-50' },
          { label: 'POS Sales', value: posOrders.length, sub: `${fmtNum(posOrders.reduce((s, o) => s + (Number(o.total) || 0), 0))} DA`, icon: <Zap className="w-4 h-4 text-amber-600" />, bg: 'bg-amber-50' },
          { label: 'Repeat Customers', value: repeatCustomerRate, sub: `${fmtPct(cancelRate)} cancel rate`, icon: <RefreshCw className="w-4 h-4 text-rose-600" />, bg: 'bg-rose-50', decimals: 1, suffix: '%' },
        ].map(({ label, value, sub, icon, bg, decimals = 0, suffix = '' }) => (
          <div key={label} className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm transition-all duration-200 hover:shadow-md hover:-translate-y-0.5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{label}</span>
              <div className={`p-2 ${bg} rounded-xl`}>{icon}</div>
            </div>
            <div className="text-2xl font-black text-slate-900"><AnimatedCounter value={value} decimals={decimals} />{suffix}</div>
            <div className="text-[10px] text-slate-500 mt-1 font-medium leading-tight">{sub}</div>
          </div>
        ))}
      </div>

      {/* ── Pre-order conversion + cancellation row ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm transition-all duration-200 hover:shadow-md hover:-translate-y-0.5">
          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Pre-Order Conversion</div>
          <div className="flex items-end gap-2">
            <div className="text-3xl font-black text-slate-900"><AnimatedCounter value={preConversion} decimals={1} />%</div>
            <div className="text-xs text-slate-500 mb-1 font-medium">{preorders.filter(p => p.status === 'fulfilled').length}/{preorders.length} fulfilled</div>
          </div>
          <div className="mt-2 h-2 bg-slate-100 rounded-full overflow-hidden">
            <div className="h-full bg-gradient-to-r from-purple-500 to-purple-400 rounded-full transition-all duration-700" style={{ width: `${preConversion}%` }} />
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm transition-all duration-200 hover:shadow-md hover:-translate-y-0.5">
          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">Cancellation Rate</div>
          <div className="flex items-end gap-2">
            <div className={`text-3xl font-black ${cancelRate > 15 ? 'text-rose-600' : cancelRate > 8 ? 'text-amber-500' : 'text-emerald-600'}`}>
              <AnimatedCounter value={cancelRate} decimals={1} />%
            </div>
            <div className="text-xs text-slate-500 mb-1">
              <DeltaBadge current={cancelThisMonth} previous={cancelPrevMonth} inverted={true} />
            </div>
          </div>
          <div className="mt-2 h-2 bg-slate-100 rounded-full overflow-hidden">
            <div className={`h-full rounded-full transition-all duration-700 ${cancelRate > 15 ? 'bg-rose-500' : cancelRate > 8 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${Math.min(cancelRate, 100)}%` }} />
          </div>
          <div className="text-[10px] text-slate-400 mt-1 font-medium">This month: {cancelThisMonth} · Prev: {cancelPrevMonth}</div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm transition-all duration-200 hover:shadow-md hover:-translate-y-0.5">
          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Revenue Forecast</div>
          <div className="text-[9px] text-slate-400 mb-2 font-medium">{forecastLabel} projection</div>
          <div className="text-2xl font-black text-slate-900"><AnimatedCounter value={forecastNextMonth} /> <span className="text-xs font-bold text-slate-400 ml-0.5">DA</span></div>
          <div className="mt-2 flex items-center gap-1 text-[10px] text-slate-500 font-medium">
            <Activity className="w-3 h-3 text-red-500" />
            <span>Based on 6-month linear trend</span>
          </div>
          <div className="mt-2 flex items-end gap-0.5 h-8">
            {monthlyRevenues.map((v, i) => {
              const maxM = Math.max(...monthlyRevenues, forecastNextMonth, 1);
              const isLast = i === monthlyRevenues.length - 1;
              return <div key={i} className={`flex-1 rounded-sm transition-colors ${isLast ? 'bg-red-300' : 'bg-slate-200 hover:bg-slate-300'}`} style={{ height: `${Math.max((v / maxM) * 100, 4)}%` }} />;
            })}
            <div className="flex-1 rounded-sm bg-red-500 opacity-60" style={{ height: `${Math.max((forecastNextMonth / Math.max(...monthlyRevenues, forecastNextMonth, 1)) * 100, 4)}%` }} />
          </div>
          <div className="text-[8px] text-slate-400 mt-0.5 text-right font-medium">← 6mo + forecast →</div>
        </div>
      </div>

      {/* ── Revenue Trend Chart + Channel Breakdown ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm transition-all duration-200 hover:shadow-md">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-3">
            <div>
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2"><TrendingUp className="w-4 h-4 text-red-600" /> Revenue Trend — {revenueMonths === 'all' ? 'All Time' : `Last ${revenueMonths} Months`}</h3>
            </div>
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg">
                {([6, 12, 24, 'all'] as const).map(opt => (
                  <button
                    key={String(opt)}
                    onClick={() => setRevenueMonths(opt)}
                    className={`px-2 py-1 rounded-md text-[10px] font-bold transition-all ${revenueMonths === opt ? 'bg-white text-red-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    {opt === 'all' ? 'All' : `${opt}M`}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-3 text-[9px] font-bold text-slate-500">
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-blue-500 inline-block" />Online</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-emerald-500 inline-block" />POS</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-sm bg-purple-400 inline-block" />Pre-order</span>
              </div>
            </div>
          </div>
          <RevenueBarChart orders={allOrders} preorders={preorders} posOrders={posOrders} monthCount={revenueMonths} />
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-4 transition-all duration-200 hover:shadow-md">
          <div>
            <h3 className="font-bold text-slate-900 text-sm">Revenue by Channel</h3>
            <p className="text-[10px] text-slate-400 font-medium">{periodLabel}</p>
          </div>
          <div className="space-y-4">
            <HBar label="🌐 Online" value={channelRevenue.online} total={channelRevenue.total} color="bg-blue-500" />
            <HBar label="⚡ POS" value={channelRevenue.pos} total={channelRevenue.total} color="bg-emerald-500" />
            <HBar label="📦 Pre-Orders" value={channelRevenue.preorder} total={channelRevenue.total} color="bg-purple-400" />
          </div>
          <div className="pt-3 border-t border-slate-100 flex justify-between text-xs font-bold">
            <span className="text-slate-700">Total</span>
            <span className="text-slate-900">{fmtNum(channelRevenue.total)} DA</span>
          </div>
        </div>
      </div>

      {/* ── Wilaya Breakdown ── */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm transition-all duration-200 hover:shadow-md">
        <h3 className="font-bold text-slate-900 text-sm mb-4 flex items-center gap-2">
          <MapPin className="w-4 h-4 text-red-600" /> Orders by Wilaya — Top 8
        </h3>
        {wilayaStats.length === 0 ? (
          <div className="text-center text-xs text-slate-400 py-6">No wilaya data in orders.</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {wilayaStats.map(w => (
              <div key={w.name} className="flex items-center gap-3 group">
                <div className="text-xs font-semibold text-slate-700 w-28 shrink-0 truncate">{w.name}</div>
                <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-red-500 to-red-400 rounded-full transition-all duration-700" style={{ width: `${(w.orders / maxWilayaOrders) * 100}%` }} />
                </div>
                <div className="text-xs text-slate-500 w-20 shrink-0 text-right">
                  <span className="font-bold text-slate-900">{w.orders}</span> orders
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Order Status Bar ── */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-3">
        <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Order Status Overview</h3>
        <div className="w-full h-3 rounded-full bg-slate-100 flex overflow-hidden gap-px">
          {Object.entries(statusCounts).map(([s, count]) => count > 0 && (
            <div key={s} title={`${s}: ${count}`} className="h-full" style={{ width: `${(count / totalForBar * 100).toFixed(1)}%`, background: statusColor[s] }} />
          ))}
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {Object.entries(statusCounts).map(([s, count]) => (
            <div key={s} className="flex items-center gap-1.5 text-xs">
              <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: statusColor[s] }} />
              <span className="text-slate-500 capitalize">{s}</span>
              <strong className="text-slate-900">{count}</strong>
              <span className="text-slate-400">({((count / totalForBar) * 100).toFixed(0)}%)</span>
            </div>
          ))}
        </div>
      </div>

      {/* ── Pipeline & Velocity (7-day revenue + waiting backlog) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
          <h3 className="font-bold text-slate-900 text-sm mb-3 flex items-center gap-2"><TrendingUp className="w-4 h-4 text-red-600" /> Revenue — Last 7 Days</h3>
          <div className="flex items-end gap-1 h-24">
            {sevenDayRevenue.map((d, i) => (
              <div key={i} className="flex-1 flex flex-col items-center gap-1 group relative">
                <div className="w-full text-center text-[9px] font-bold text-slate-500 leading-none mb-0.5">{d.rev > 0 ? fmtShort(d.rev) : ''}</div>
                <div className="w-full rounded-t-md bg-gradient-to-t from-red-500 to-red-400 transition-all duration-700" style={{ height: `${Math.max((d.rev / max7dRev) * 100, 4)}%` }} />
                <div className="text-[8px] sm:text-[9px] text-slate-400 font-bold">{d.label}</div>
                <div className="absolute bottom-full mb-1 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-[9px] rounded-lg px-2 py-1 opacity-0 md:group-hover:opacity-100 transition-opacity z-20 shadow-xl pointer-events-none whitespace-nowrap">
                  {fmtNum(d.rev)} DA
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-3">
          <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2"><ListOrdered className="w-4 h-4 text-red-600" /> Order Pipeline</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="bg-amber-50 p-3 rounded-xl text-center">
              <div className="text-lg font-black text-amber-700">{waitingPipeline.count}</div>
              <div className="text-[10px] text-amber-600 font-semibold mt-0.5">Waiting</div>
            </div>
            <div className="bg-rose-50 p-3 rounded-xl text-center">
              <div className="text-lg font-black text-rose-700">{waitingPipeline.over48}</div>
              <div className="text-[10px] text-rose-600 font-semibold mt-0.5">Waiting &gt;48h</div>
            </div>
            <div className="bg-slate-50 p-3 rounded-xl text-center">
              <div className="text-lg font-black text-slate-800">{statusCounts.confirmed + statusCounts.shipping}</div>
              <div className="text-[10px] text-slate-500 font-semibold mt-0.5">Confirmed/Shipping</div>
            </div>
          </div>
          {waitingPipeline.oldest ? (
            <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-500" />
              Oldest waiting: <strong className="text-slate-800">#{waitingPipeline.oldest.id}</strong>
              <span className="font-bold text-amber-600">({Math.max(0, Math.floor((Date.now() - getDateMs(waitingPipeline.oldest)) / 3600000))}h ago)</span>
            </div>
          ) : (
            <div className="text-[11px] text-emerald-600 font-semibold flex items-center gap-1.5">
              <CheckCircle className="w-3.5 h-3.5" /> No orders currently waiting.
            </div>
          )}
        </div>
      </div>

      {/* ── Dashboard Tabs ── */}
      <div className="flex gap-2 bg-slate-100 p-1 rounded-xl w-fit print:hidden">
        <button onClick={() => setDashTab('orders')} className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${dashTab === 'orders' ? 'bg-white text-red-700 shadow-sm' : 'text-slate-500'}`}>📦 Orders</button>
        <button onClick={() => setDashTab('financial')} className={`px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${dashTab === 'financial' ? 'bg-white text-red-700 shadow-sm' : 'text-slate-500'}`}>💰 Financial</button>
      </div>

      {/* ── ORDERS TAB ── */}
      {dashTab === 'orders' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Top Products */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
            <h3 className="font-bold text-slate-900 text-sm mb-4 flex items-center gap-2"><BarChart2 className="w-4 h-4 text-red-600" /> Top Products Sold</h3>
            {topProducts.length === 0 ? <div className="text-center text-xs text-slate-400 py-8">No data yet</div> : (
              <div className="space-y-3">
                {topProducts.map(([name, qty], i) => (
                  <div key={name} className="flex items-center gap-3">
                    <div className={`w-7 h-7 rounded-xl flex items-center justify-center text-sm font-black shrink-0 ${i === 0 ? 'bg-amber-50' : i === 1 ? 'bg-slate-100' : i === 2 ? 'bg-orange-50' : 'bg-slate-50'}`}>
                      {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : <span className="text-[11px] text-slate-500">{i + 1}</span>}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-semibold text-slate-800 truncate">{name}</div>
                      <div className="mt-1.5 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full rounded-full bg-gradient-to-r from-red-500 to-red-400 transition-all duration-700" style={{ width: `${Math.round((qty / maxTopQty) * 100)}%` }} />
                      </div>
                    </div>
                    <span className="text-xs font-bold text-slate-700 shrink-0 bg-slate-100 px-2 py-0.5 rounded-lg">{qty} sold</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Orders with quick-confirm */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
            <h3 className="font-bold text-slate-900 text-sm mb-4 flex items-center gap-2"><ListOrdered className="w-4 h-4 text-red-600" /> Recent Orders</h3>
            {allOrders.length === 0 ? <div className="text-center text-xs text-slate-400 py-8">No orders yet</div> : (
              <div className="divide-y divide-slate-50">
                {allOrders.slice(0, 7).map(o => {
                  const name = `${o.first_name || o.firstName || ''} ${o.last_name || o.lastName || ''}`.trim() || '—';
                  let dateStr = '—';
                  try { if (o.created_at || o.date) dateStr = new Date((o.created_at || o.date)!).toLocaleDateString('en-GB'); } catch { }
                  const isWaiting = o.status === 'waiting';
                  const isConfirming = confirmingId === o.id;
                  return (
                    <div key={o.id} className="py-2 flex items-center gap-2 hover:bg-slate-50/60 -mx-1 px-1 rounded-xl transition-colors">
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-semibold text-slate-900 truncate">{name}</div>
                        <div className="text-[10px] text-slate-400">{dateStr} · {(o.items || []).length} item(s)</div>
                      </div>
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-full capitalize shrink-0 ${statusBadge[o.status] || 'bg-slate-100 text-slate-600'}`}>{o.status}</span>
                      <div className="text-xs font-black text-slate-900 shrink-0">{fmtNum(Number(o.total) || 0)} DA</div>
                      {isWaiting && onUpdateOrderStatus && (
                        <button onClick={() => handleQuickConfirm(o.id)}
                          disabled={isConfirming}
                          title="Quick confirm"
                          className="shrink-0 p-2 bg-emerald-50 text-emerald-600 hover:bg-emerald-100 rounded-lg transition-colors disabled:opacity-50">
                          {isConfirming ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── FINANCIAL TAB ── */}
      {dashTab === 'financial' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Stock Valuation */}
            <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col space-y-4">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-2">
                <Warehouse className="w-3.5 h-3.5 text-purple-500" /> Stock Valuation
              </h3>
              
              {/* DZD Stock */}
              <div className="space-y-2 border border-emerald-100 bg-emerald-50/30 p-3 rounded-xl">
                <div className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider flex justify-between items-center">
                  <span>Algeria Stock (DZD)</span>
                  <span className="bg-emerald-100 text-emerald-700 px-1.5 py-0.5 rounded-md text-[9px]">{stockDzdCount} units</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-white p-2 rounded-lg border border-emerald-100 shadow-sm">
                    <div className="text-[9px] text-emerald-600 font-semibold mb-0.5">Retail Value</div>
                    <div className="text-sm font-black text-emerald-700">{fmtNum(stockDzdRetail)} DA</div>
                  </div>
                  <div className="bg-white p-2 rounded-lg border border-slate-100 shadow-sm">
                    <div className="text-[9px] text-slate-500 font-semibold mb-0.5">Cost Price</div>
                    <div className="text-sm font-black text-slate-900">{stockDzdCostEur.toFixed(2)} €</div>
                  </div>
                </div>
              </div>

              {/* EU Stock */}
              <div className="space-y-2 border border-blue-100 bg-blue-50/30 p-3 rounded-xl">
                <div className="text-[11px] font-bold text-blue-800 uppercase tracking-wider flex justify-between items-center">
                  <span>Europe Stock (EU)</span>
                  <span className="bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded-md text-[9px]">{stockEuCount} units</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-white p-2 rounded-lg border border-blue-100 shadow-sm">
                    <div className="text-[9px] text-blue-600 font-semibold mb-0.5">Retail Value</div>
                    <div className="text-sm font-black text-blue-700">{fmtNum(stockEuRetail)} DA</div>
                  </div>
                  <div className="bg-white p-2 rounded-lg border border-slate-100 shadow-sm">
                    <div className="text-[9px] text-slate-500 font-semibold mb-0.5">Cost Price</div>
                    <div className="text-sm font-black text-slate-900">{stockEuCostEur.toFixed(2)} €</div>
                  </div>
                </div>
              </div>
            </div>

            {/* P&L */}
            <div className="lg:col-span-2 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm">
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-4 flex items-center gap-2"><TrendingUp className="w-3.5 h-3.5 text-emerald-500" /> P&amp;L Summary — {periodLabel}</h3>
              <div className="space-y-1.5">
                {[
                  { label: 'Gross Revenue', value: grossRevenue, color: 'text-slate-900', prefix: '' },
                  { label: 'Product Sales', value: revenueSplit.product, color: 'text-slate-700', prefix: '' },
                  { label: 'Delivery Fees', value: revenueSplit.delivery, color: 'text-slate-700', prefix: '' },
                  { label: 'Promo Discounts', value: revenueSplit.promo, color: 'text-rose-600', prefix: '–' },
                  { label: 'COGS (actual/est.)', value: totalCOGS, color: 'text-rose-600', prefix: '–', note: 'SKU-linked where available' },
                  { label: 'Gross Profit', value: grossProfit, color: grossProfit >= 0 ? 'text-emerald-600' : 'text-rose-600', prefix: grossProfit >= 0 ? '+' : '–', bold: true },
                  { label: 'Operating Expenses (DZD)', value: opexPeriodDzdNative, color: 'text-rose-600', prefix: '–', unit: 'DA', note: `${periodLabel.toLowerCase()} only` },
                  { label: 'Operating Expenses (EUR)', value: opexPeriodEurNative, color: 'text-rose-600', prefix: '–', unit: '€', note: `converted at ${fmtNum(eurRate)} DA/€ for Net Profit` },
                ].map(({ label, value, color, prefix, bold, note, unit }: any) => (
                  <div key={label} className={`flex justify-between items-start py-2 border-b border-slate-50 ${bold ? 'font-bold border-t border-slate-200 pt-3 mt-1' : ''}`}>
                    <div>
                      <div className={`text-xs ${bold ? 'text-slate-900' : 'text-slate-500'}`}>{label}</div>
                      {note && <div className="text-[9px] text-slate-400">{note}</div>}
                    </div>
                    <span className={`text-xs font-bold ${color} ml-4`}>{prefix}{(unit === '€' ? fmtEur : fmtNum)(Math.abs(value))} {unit || 'DA'}</span>
                  </div>
                ))}
                <div className="flex justify-between items-center pt-3 font-bold">
                  <span className="text-slate-900">Net Profit (After OPEX)</span>
                  <span className={`text-sm ${netProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {netProfit >= 0 ? '+' : ''}{fmtNum(netProfit)} DA
                    <span className={`ml-2 text-[10px] px-1.5 py-0.5 rounded-full ${netProfit >= 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>{fmtPct(netMarginPct)}</span>
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Product Profitability Table */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2"><DollarSign className="w-4 h-4 text-red-600" /> Product Profitability</h3>
              <span className="text-[10px] text-slate-400">Top 10 · {periodLabel}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500 font-bold">
                  <tr>
                    <th className="p-3 text-left">Product</th>
                    <th className="p-3 text-center">Qty</th>
                    <th className="p-3 text-right">Revenue</th>
                    <th className="p-3 text-right">COGS</th>
                    <th className="p-3 text-right">Profit</th>
                    <th className="p-3 text-center">Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {profitabilityRows.length === 0
                    ? <tr><td colSpan={6} className="text-center text-slate-400 py-8">No sales data for this period.</td></tr>
                    : profitabilityRows.map(row => {
                      const profit = row.revenue - row.cogs;
                      const margin = row.revenue > 0 ? (profit / row.revenue) * 100 : 0;
                      return (
                        <tr key={row.name} className="hover:bg-slate-50/80 transition-colors">
                          <td className="p-3 font-semibold text-slate-800">{row.name}</td>
                          <td className="p-3 text-center"><span className="bg-slate-100 text-slate-700 font-bold px-2 py-0.5 rounded-lg">{row.qty}</span></td>
                          <td className="p-3 text-right text-slate-700">{fmtNum(row.revenue)} DA</td>
                          <td className="p-3 text-right text-rose-500">{fmtNum(row.cogs)} DA</td>
                          <td className={`p-3 text-right font-bold ${profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{profit >= 0 ? '+' : ''}{fmtNum(profit)} DA</td>
                          <td className="p-3 text-center"><span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${profit >= 0 ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>{margin.toFixed(1)}%</span></td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ── Low Stock Alerts (with velocity) ── */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" /> Low Stock Alerts
            {lowStockAlerts.length > 0 && <span className="bg-amber-100 text-amber-700 text-[10px] font-bold px-2 py-0.5 rounded-full">{lowStockAlerts.length}</span>}
          </h3>
          {lowStockAlerts.length > 3 && (
            <button onClick={() => setLowStockAll(v => !v)} className="text-xs font-semibold text-red-700 hover:text-red-800 flex items-center gap-1">
              {lowStockAll ? 'Show Less' : `View All (${lowStockAlerts.length})`}
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${lowStockAll ? 'rotate-180' : ''}`} />
            </button>
          )}
        </div>
        {lowStockAlerts.length === 0 ? (
          <div className="p-6 text-center text-xs text-emerald-600 font-semibold flex items-center justify-center gap-2">
            <CheckCircle className="w-4 h-4" /> All products &amp; inventory items are sufficiently stocked!
          </div>
        ) : (
          <div className={lowStockAll ? 'max-h-96 overflow-y-auto' : ''}>
            {(lowStockAll ? lowStockAlerts : lowStockAlerts.slice(0, 3)).map(a => (
              <div key={`${a.sku}-${a.name}`} className="flex items-center justify-between px-5 py-3.5 border-b border-slate-50 last:border-0 hover:bg-slate-50/60 transition-colors">
                <div className="min-w-0 flex-1 pr-4">
                  <div className="text-xs font-semibold text-slate-800 truncate">{a.name}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5 flex items-center gap-2">
                    <span>SKU: {a.sku}</span>
                    {a.daysLeft !== null && (
                      <span className={`font-bold ${a.daysLeft <= 3 ? 'text-red-500' : a.daysLeft <= 7 ? 'text-amber-500' : 'text-slate-500'}`}>
                        · ~{a.daysLeft}d until out
                      </span>
                    )}
                    {a.daysLeft === null && <span className="text-slate-400">· velocity unknown</span>}
                    {a.suggested !== null && <span className="font-bold text-emerald-600">· restock ≈{a.suggested}u (14d)</span>}
                  </div>
                </div>
                <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full shrink-0 ${a.stock === 0 ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>
                  {a.stock === 0 ? '⛔ Out of Stock' : `⚠️ Low (${a.stock})`}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ── Expiring Soon (best-before tracking) ── */}
      {expiringSoon.length > 0 && (
        <div className="bg-white rounded-2xl border border-rose-200/80 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-rose-100 bg-rose-50/40 flex items-center justify-between">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-500" /> Expiring Soon
              <span className="bg-rose-100 text-rose-700 text-[10px] font-bold px-2 py-0.5 rounded-full">{expiringSoon.length}</span>
            </h3>
            <span className="text-[10px] text-slate-500 font-medium">best-before within 60 days · in stock</span>
          </div>
          <div>
            {expiringSoon.map(({ item, days }) => (
              <div key={item.id} className="flex items-center justify-between px-5 py-3.5 border-b border-slate-50 last:border-0 hover:bg-slate-50/60 transition-colors">
                <div className="min-w-0 flex-1 pr-4">
                  <div className="text-xs font-semibold text-slate-800 truncate">
                    {item.brand ? item.brand + ' – ' : ''}{item.name}{item.variant_spec ? ` (${item.variant_spec})` : ''}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">SKU: {item.id} · stock: {item.stock}</div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-bold text-slate-700">{item.best_before}</div>
                  <div className={`text-[10px] font-black ${days! < 0 ? 'text-rose-700 uppercase' : days! <= 30 ? 'text-rose-600' : 'text-amber-600'}`}>
                    {days! < 0 ? `Expired ${Math.abs(days!)}d ago` : days === 0 ? 'Expires today' : `${days}d left`}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

    </div>
  );
};
