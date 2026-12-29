import React, { useState } from 'react';
import { Order, InventoryItem, Product, DeliveryPrice, Customer } from '../types';
import { calculateOrderProfit } from '../lib/calculations';
import { ShoppingBag, Search, Eye, Trash2, CheckCircle2, Clock, Truck, XCircle, X, Filter, Printer, MapPin, User, Calendar, Copy, Check, MessageCircle, Edit3, Plus } from 'lucide-react';
import { PhoneContactAction } from '../components/PhoneContactAction';
import { WhatsAppTemplates, getWhatsAppUrl } from '../lib/whatsapp';
import { WILAYA_OPTIONS } from '../lib/algeriaLocations';

export function shortenProductName(name: string, variant?: string): string {
  if (!name) return "";
  let clean = name.trim();
  
  // 1. Strip brand prefixes
  clean = clean.replace(/^(prozis|optimum nutrition|applied nutrition|biotechusa|scitec|muscletech|dymatize|allmax|rule 1|mutant|olimp|now foods)\s*[-:]\s*/i, "");
  
  // 2. Strip generic filler words like "Tablets of", "Capsules of", "Boite de", "Softgels of"
  clean = clean.replace(/\b(tablets|capsules|caps|softgels|gummies|sachets|packs)\s+of\b/gi, "");
  clean = clean.replace(/(\d+)\s*(capsules|caps|tablets|softgels|gummies|sachets|packs)\b/gi, "$1");
  clean = clean.replace(/\b(tablets|capsules|caps|softgels|gummies|sachets|packs)\b/gi, "");
  clean = clean.replace(/\b1000mg\b/gi, "");
  clean = clean.replace(/\b500mg\b/gi, "");
  clean = clean.replace(/\s+/g, " ").trim();

  // 3. Extract quantity / size specification from variant
  let varStr = (variant || "").trim();
  varStr = varStr.replace(/(\d+)\s*(capsules|caps|tablets|softgels|gummies|sachets|packs)\b/gi, "$1");
  varStr = varStr.replace(/\b(capsules|caps|tablets|softgels)\b/gi, "").trim();

  if (varStr && !clean.toLowerCase().includes(varStr.toLowerCase())) {
    clean = `${clean} ${varStr}`;
  }

  return clean;
}

export function formatOrderShortSummary(items: any[]): string {
  if (!Array.isArray(items) || items.length === 0) return "—";
  return items.map(item => {
    const rawName = item.name || item.product_name || item.productName || "Product";
    const rawVariant = item.variant || item.variant_spec || "";
    const qty = Number(item.qty || item.quantity || 1);
    const shortName = shortenProductName(rawName, rawVariant);
    return `${shortName} (${qty})`;
  }).join(", ");
}

export function formatEcotrackProduit(items: any[]): string {
  const totalUnits = (Array.isArray(items) ? items : []).reduce(
    (sum, it) => sum + Math.max(0, Number(it?.qty ?? it?.quantity ?? 1) || 0),
    0,
  );
  return `Standard Pack (${totalUnits})`;
}

export const DELIVERY_CARRIERS = [
  { slug: 'packers', label: 'Packers', buttonClass: 'bg-orange-600 hover:bg-orange-700' },
  { slug: 'imir', label: 'Imir', buttonClass: 'bg-sky-600 hover:bg-sky-700' },
  { slug: 'ghost', label: 'Ghost', buttonClass: 'bg-violet-600 hover:bg-violet-700' },
] as const;

export function getOrderCarrierInfo(order: Partial<Order> | null): { slug: string; label: string; trackingId: string } | null {
  if (!order) return null;
  const slug = String(order.delivery_carrier || '').trim().toLowerCase();
  const found = DELIVERY_CARRIERS.find(c => c.slug === slug);
  if (found && order.carrier_tracking_id) {
    return { slug: found.slug, label: found.label, trackingId: String(order.carrier_tracking_id) };
  }
  if (order.packers_tracking_id) {
    return { slug: 'packers', label: 'Packers', trackingId: String(order.packers_tracking_id) };
  }
  if (order.ecotrack_id) {
    return { slug: 'legacy', label: 'Previous carrier', trackingId: String(order.ecotrack_id) };
  }
  return null;
}

interface OrdersPageProps {
  orders: Order[];
  inventoryItems: InventoryItem[];
  products: Product[];
  deliveryPrices: DeliveryPrice[];
  customers: Customer[];
  onUpdateStatus: (orderId: string, status: Order['status']) => Promise<void>;
  onDeleteOrder: (orderId: string) => Promise<void>;
  onEditOrderItems: (orderId: string, newItems: any[]) => Promise<{ subtotal: number; total: number }>;
  onAddOrder: (payload: {
    firstName: string;
    phone: string;
    address: string;
    wilaya: string;
    commune: string;
    deliveryType: 'home' | 'office';
    deliveryCost: number;
    discount: number;
    items: any[];
    subtotal: number;
    total: number;
  }) => Promise<void>;
  onLogPayment?: (orderId: string, amount: number, markFullyPaid?: boolean) => Promise<void>;
  onOrderPatch?: (orderId: string, patch: Partial<Order>) => void;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
  defaultEurRate: number;
}

export function getSourceType(source?: string): 'pos' | 'pre-order' | 'storefront' {
  if (!source) return 'storefront';
  const s = source.toLowerCase().trim();
  if (s === 'pos' || s.includes('pos')) return 'pos';
  if (s.includes('pre')) return 'pre-order';
  return 'storefront';
}

export function getDerivedPaymentStatus(o: any): 'paid' | 'partial' | 'unpaid' {
  if (o.payment_status === 'paid' || o.payment_status === 'partial') return o.payment_status;
  // Fallback for legacy orders created before the debt feature (Oct 4, 2026).
  // If they are not explicitly 'unpaid' status, we assume they were paid so they don't flood the debt tab.
  const isLegacy = new Date(o.date || o.created_at || 0).getTime() < new Date('2026-10-04T00:00:00Z').getTime();
  if (isLegacy && o.status !== 'unpaid' && o.status !== 'waiting') {
    return 'paid';
  }
  return o.payment_status || 'unpaid';
}

const OrderSummaryBox: React.FC<{ items: any[] }> = ({ items }) => {
  const [copied, setCopied] = useState(false);
  const summaryText = formatOrderShortSummary(items);

  const handleCopy = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!summaryText || summaryText === '—') return;

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(summaryText).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      });
    } else {
      const input = document.createElement('input');
      input.value = summaryText;
      document.body.appendChild(input);
      input.select();
      try {
        document.execCommand('copy');
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch (err) {}
      document.body.removeChild(input);
    }
  };

  return (
    <div className="bg-gradient-to-r from-amber-50 to-orange-50/60 border border-amber-200/90 p-3.5 rounded-xl flex items-center justify-between gap-3 shadow-2xs">
      <div className="flex-1 min-w-0">
        <span className="text-[11px] font-bold text-amber-900 uppercase tracking-wider block mb-1 flex items-center gap-1.5">
          <span>📦 Order Summary</span>
        </span>
        <p className="text-xs font-semibold text-slate-800 leading-relaxed font-mono bg-white/90 p-2 rounded-lg border border-amber-200/60 select-all break-words">
          {summaryText}
        </p>
      </div>
      <button
        type="button"
        onClick={handleCopy}
        className="px-3 py-2 bg-white hover:bg-amber-100/80 text-amber-900 border border-amber-300 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 shadow-2xs active:scale-95 cursor-pointer"
        title="Copy formatted order summary to clipboard"
      >
        {copied ? (
          <>
            <Check className="w-3.5 h-3.5 text-emerald-600" />
            <span className="text-emerald-700 font-bold">Copied!</span>
          </>
        ) : (
          <>
            <Copy className="w-3.5 h-3.5 text-amber-700" />
            <span>Copy Summary</span>
          </>
        )}
      </button>
    </div>
  );
};

export const OrdersPage: React.FC<OrdersPageProps> = ({
  orders,
  inventoryItems,
  products,
  deliveryPrices,
  customers,
  onUpdateStatus,
  onDeleteOrder,
  onEditOrderItems,
  onAddOrder,
  onLogPayment,
  onOrderPatch,
  showToast,
  defaultEurRate
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [selectedSource, setSelectedSource] = useState<string>('all');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);

  // ─── ADD ORDER MODE ───
  const [isAddOrderOpen, setIsAddOrderOpen] = useState(false);
  const [isSavingNewOrder, setIsSavingNewOrder] = useState(false);
  const [newOrderForm, setNewOrderForm] = useState({
    firstName: '',
    phone: '',
    address: '',
    wilaya: '',
    commune: '',
    deliveryType: 'home' as 'home' | 'office',
    deliveryCost: 0,
    discount: 0,
  });
  const [newOrderItems, setNewOrderItems] = useState<any[]>([]);
  const [newOrderQuery, setNewOrderQuery] = useState('');
  const [newOrderCustomerQuery, setNewOrderCustomerQuery] = useState('');

  // ── EDIT ITEMS MODE ──
  const [editingItems, setEditingItems] = useState(false);
  const [editItems, setEditItems] = useState<any[]>([]);
  const [addQuery, setAddQuery] = useState('');
  const [isSavingItems, setIsSavingItems] = useState(false);

  const lineUnitPrice = (it: any): number => {
    let u = Number(it.unitPrice || it.unit_price || it.price || 0);
    if (u < 0) {
      const prod = products.find(p => p.id === (it.productId || it.product_id) || p.name === (it.name || it.product_name));
      if (prod) {
        const base = Number(prod.price) || (prod.variants?.[0]?.price ? Number(prod.variants[0].price) : 0);
        const disc = Number(prod.discount) || 0;
        u = disc > 0 ? (disc <= 100 ? Math.max(0, Math.round(base * (1 - disc / 100))) : Math.max(0, Math.round(base - disc))) : base;
      } else {
        u = Math.abs(u);
      }
    }
    return u;
  };

  const computeTotals = (items: any[]) => {
    const subtotal = items.reduce((s, it) => s + (lineUnitPrice(it) * (Number(it.qty) || 1)), 0);
    const delCost = Number(selectedOrder?.delivery_cost || selectedOrder?.deliveryCost || 0);
    const promo = Number(selectedOrder?.promoDiscount || (selectedOrder as any)?.promo_discount || 0);
    const posDiscount = Math.max(0, (Number(selectedOrder?.subtotal) || 0) - (Number(selectedOrder?.total) || 0));
    const isPos = (selectedOrder?.source || '').toLowerCase().includes('pos');
    const total = isPos ? Math.max(0, subtotal - posDiscount) : Math.max(0, subtotal + delCost - promo);
    return { subtotal, total };
  };

  const startEditingItems = () => {
    if (!selectedOrder) return;
    setEditItems((selectedOrder.items || []).map(it => ({ ...it, qty: Number(it.qty) || 1 })));
    setAddQuery('');
    setEditingItems(true);
  };

  const cancelEditingItems = () => {
    setEditingItems(false);
    setEditItems([]);
    setAddQuery('');
  };

  const saveEditingItems = async () => {
    if (!selectedOrder || isSavingItems) return;
    setIsSavingItems(true);
    try {
      const normalized = editItems.map(it => {
        const up = lineUnitPrice(it);
        return { ...it, qty: Math.max(1, Number(it.qty) || 1), unitPrice: up, lineTotal: up * Math.max(1, Number(it.qty) || 1) };
      });
      const res = await onEditOrderItems(selectedOrder.id, normalized);
      setSelectedOrder(prev => prev ? { ...prev, items: normalized, subtotal: res.subtotal, total: res.total } : prev);
      cancelEditingItems();
    } catch(e) {
      showToast?.("Error saving order items", "error");
    } finally {
      setIsSavingItems(false);
    }
  };

  const editItemQty = (idx: number, delta: number) => {
    setEditItems(prev => prev.map((it, i) => {
      if (i !== idx) return it;
      const next = Math.max(1, (Number(it.qty) || 1) + delta);
      return { ...it, qty: next };
    }));
  };

  const removeEditItem = (idx: number) => setEditItems(prev => prev.filter((_, i) => i !== idx));

  const addPickResult = (line: any) => {
    setEditItems(prev => [...prev, { ...line, qty: 1 }]);
    setAddQuery('');
  };

  const editAddResults = (() => {
    const q = addQuery.trim().toLowerCase();
    if (!q) return [];
    const inv = inventoryItems.filter(i => i.id.toLowerCase().includes(q) || i.name.toLowerCase().includes(q) || (i.brand || '').toLowerCase().includes(q))
      .map(i => ({
        productId: i.id,
        name: `${i.brand ? i.brand + ' - ' : ''}${i.name}`,
        variant: i.variant_spec || i.size || 'Standard',
        flavor: '',
        price: Number(i.retail_dzd) || 0
      }));
    const cats = products.filter(p => p.status === 'active' && (p.name.toLowerCase().includes(q) || (p.brand || '').toLowerCase().includes(q)))
      .slice(0, 8)
      .map(p => {
        const v = Array.isArray(p.variants) && p.variants.length > 0 ? p.variants[0] : (p as any).variants || {};
        const vLabel = typeof v === 'string' ? v : (v.label || (v.weight ? `${v.weight}${v.unit || ''}` : v.name || v.sku || 'Standard'));
        const firstFlavor = Array.isArray(p.flavors) && p.flavors.length > 0
          ? (typeof p.flavors[0] === 'object' ? String(p.flavors[0].name || '') : String(p.flavors[0]))
          : '';
        return {
          productId: p.id,
          name: `${p.brand ? p.brand + ' - ' : ''}${p.name}`,
          variant: String(vLabel || ''),
          flavor: firstFlavor,
          price: Number(v.price) || Number(p.variants?.[0]?.price) || Number((p as any).price) || 0
        };
      });
    return [...inv, ...cats].slice(0, 12);
  })();

  const resetNewOrderForm = () => {
    setNewOrderForm({
      firstName: '',
      phone: '',
      address: '',
      wilaya: '',
      commune: '',
      deliveryType: 'home',
      deliveryCost: 0,
      discount: 0,
    });
    setNewOrderItems([]);
    setNewOrderQuery('');
    setNewOrderCustomerQuery('');
  };

  const openAddOrder = () => {
    resetNewOrderForm();
    setIsAddOrderOpen(true);
  };

  const closeAddOrder = () => {
    if (isSavingNewOrder) return;
    setIsAddOrderOpen(false);
  };

  const newOrderCustomerResults = (() => {
    const q = newOrderCustomerQuery.trim().toLowerCase();
    if (!q) return [];
    return (customers || [])
      .filter(c => {
        const name = `${c.first_name || ''} ${c.last_name || ''} ${c.name || ''}`.toLowerCase();
        const phone = String(c.phone || '').toLowerCase();
        return name.includes(q) || phone.includes(q);
      })
      .slice(0, 8);
  })();

  const pickNewOrderCustomer = (c: Customer) => {
    const fullName = (`${c.first_name || ''} ${c.last_name || ''}`.trim() || c.name || '').trim();
    const rawWilaya = String(c.wilaya || '').trim();
    const rawNorm = rawWilaya.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const digits = rawWilaya.match(/\b\d+\b/);
    const num = digits ? parseInt(digits[0], 10) : NaN;
    const matchedWilaya = WILAYA_OPTIONS.find(w => {
      if (w.label.toLowerCase() === rawNorm || w.name.toLowerCase() === rawNorm || w.code === rawWilaya) return true;
      const wNorm = w.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (wNorm === rawNorm) return true;
      if (!Number.isNaN(num) && parseInt(w.code, 10) === num) return true;
      return false;
    });
    const wilaya = matchedWilaya ? matchedWilaya.label : rawWilaya;
    setNewOrderField({
      firstName: fullName,
      phone: String(c.phone || '').trim(),
      address: String(c.address || '').trim(),
      wilaya,
      commune: String(c.commune || '').trim(),
    });
    setNewOrderCustomerQuery('');
  };

  const getDeliveryPriceForWilaya = (wilaya: string, type: 'home' | 'office') => {
    const targetRaw = String(wilaya || '').trim().toLowerCase();
    if (!targetRaw) return 0;
    const targetNorm = targetRaw.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const targetDigits = targetRaw.match(/\b\d+\b/);
    const targetNum = targetDigits ? parseInt(targetDigits[0], 10) : NaN;

    const row = (deliveryPrices || []).find(dp => {
      const raw = String(dp.wilaya || '').trim().toLowerCase();
      if (!raw) return false;
      const norm = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const digits = raw.match(/\b\d+\b/);
      if (digits && !Number.isNaN(targetNum)) {
        const n = parseInt(digits[0], 10);
        if (!Number.isNaN(n) && n === targetNum) return true;
      }
      if (norm === targetNorm || raw === targetRaw) return true;
      if (targetNorm && (norm.includes(targetNorm) || targetNorm.includes(norm))) return true;
      return false;
    });
    if (!row) return 0;
    const val = type === 'office' ? row.office_price : row.home_price;
    return Math.max(0, Number(val) || 0);
  };

  const setNewOrderField = (patch: Partial<typeof newOrderForm>) => {
    setNewOrderForm(prev => {
      const next = { ...prev, ...patch };
      const wilayaChanged = patch.wilaya !== undefined && patch.wilaya !== prev.wilaya;
      const typeChanged = patch.deliveryType !== undefined && patch.deliveryType !== prev.deliveryType;
      if (wilayaChanged && patch.commune === undefined) {
        next.commune = '';
      }
      // Auto-fill delivery price when wilaya/type changes, unless user is manually editing deliveryCost alone
      if ((wilayaChanged || typeChanged) && patch.deliveryCost === undefined) {
        next.deliveryCost = getDeliveryPriceForWilaya(next.wilaya, next.deliveryType);
      }
      return next;
    });
  };

  const newOrderAddResults = (() => {
    const q = newOrderQuery.trim().toLowerCase();
    if (!q) return [];
    const inv = inventoryItems.filter(i => i.id.toLowerCase().includes(q) || i.name.toLowerCase().includes(q) || (i.brand || '').toLowerCase().includes(q))
      .map(i => ({
        productId: i.id,
        name: `${i.brand ? i.brand + ' - ' : ''}${i.name}`,
        variant: i.variant_spec || i.size || 'Standard',
        flavor: '',
        price: Number(i.retail_dzd) || 0
      }));
    const cats = products.filter(p => p.status === 'active' && (p.name.toLowerCase().includes(q) || (p.brand || '').toLowerCase().includes(q)))
      .slice(0, 8)
      .map(p => {
        const v = Array.isArray(p.variants) && p.variants.length > 0 ? p.variants[0] : (p as any).variants || {};
        const vLabel = typeof v === 'string' ? v : (v.label || (v.weight ? `${v.weight}${v.unit || ''}` : v.name || v.sku || 'Standard'));
        const firstFlavor = Array.isArray(p.flavors) && p.flavors.length > 0
          ? (typeof p.flavors[0] === 'object' ? String(p.flavors[0].name || '') : String(p.flavors[0]))
          : '';
        return {
          productId: p.id,
          name: `${p.brand ? p.brand + ' - ' : ''}${p.name}`,
          variant: String(vLabel || ''),
          flavor: firstFlavor,
          price: Number(v.price) || Number(p.variants?.[0]?.price) || Number((p as any).price) || 0
        };
      });
    return [...inv, ...cats].slice(0, 12);
  })();

  const addNewOrderItem = (line: any) => {
    setNewOrderItems(prev => [...prev, { ...line, qty: 1 }]);
    setNewOrderQuery('');
  };
  const removeNewOrderItem = (idx: number) => setNewOrderItems(prev => prev.filter((_, i) => i !== idx));
  const newOrderItemQty = (idx: number, delta: number) => {
    setNewOrderItems(prev => prev.map((it, i) => i === idx ? { ...it, qty: Math.max(1, (Number(it.qty) || 1) + delta) } : it));
  };

  const newOrderSubtotal = newOrderItems.reduce((s, it) => s + (lineUnitPrice(it) * (Number(it.qty) || 1)), 0);
  const newOrderDeliveryCost = Math.max(0, Number(newOrderForm.deliveryCost) || 0);
  const newOrderDiscount = Math.max(0, Number(newOrderForm.discount) || 0);
  const newOrderTotal = Math.max(0, newOrderSubtotal + newOrderDeliveryCost - newOrderDiscount);

  const submitNewOrder = async () => {
    const fullName = newOrderForm.firstName.trim();
    const phone = newOrderForm.phone.trim();
    if (!fullName) { showToast('Full name is required', 'error'); return; }
    if (!phone) { showToast('Phone number is required', 'error'); return; }
    if (newOrderItems.length === 0) { showToast('Add at least one product', 'error'); return; }
    if (isSavingNewOrder) return;
    setIsSavingNewOrder(true);
    try {
      const normalizedItems = newOrderItems.map(it => {
        const qty = Math.max(1, Number(it.qty) || 1);
        const unitPrice = lineUnitPrice(it);
        return { ...it, qty, unitPrice, price: unitPrice, lineTotal: unitPrice * qty };
      });
      await onAddOrder({
        firstName: fullName,
        phone,
        address: newOrderForm.address.trim(),
        wilaya: newOrderForm.wilaya.trim(),
        commune: newOrderForm.commune.trim(),
        deliveryType: newOrderForm.deliveryType,
        deliveryCost: newOrderDeliveryCost,
        discount: newOrderDiscount,
        items: normalizedItems,
        subtotal: newOrderSubtotal,
        total: newOrderTotal,
      });
      setIsAddOrderOpen(false);
      resetNewOrderForm();
    } catch (e: any) {
      console.error('Add order failed', e);
      showToast(e?.message || 'Failed to create order', 'error');
    } finally {
      setIsSavingNewOrder(false);
    }
  };

  const editTotals = editingItems && selectedOrder ? computeTotals(editItems) : null;
  const editChanged = editingItems && selectedOrder ?
    JSON.stringify(editItems.map(it => ({ k: String(it.productId || it.product_id || it.name), q: Number(it.qty) || 1 }))) !==
    JSON.stringify((selectedOrder.items || []).map(it => ({ k: String(it.productId || it.product_id || it.name), q: Number(it.qty) || 1 })))
    : false;

  const [submittingCarrier, setSubmittingCarrier] = useState<string | null>(null);

  const handleEcotrackSubmit = async (order: Order, carrierSlug: string) => {
    if (submittingCarrier) return;
    const carrier = DELIVERY_CARRIERS.find(c => c.slug === carrierSlug);
    if (!carrier) return;

    const existing = getOrderCarrierInfo(order);
    if (existing) {
      const isSameCarrier = existing.slug === carrier.slug;
      const confirmMsg = isSameCarrier
        ? `This order is already dispatched to ${existing.label} (tracking ${existing.trackingId}).\n\nSend it to ${carrier.label} again? This creates a NEW parcel at ${carrier.label}.`
        : `This order is already dispatched to ${existing.label} (tracking ${existing.trackingId}).\n\nSend it to ${carrier.label} instead? Customer tracking will switch to ${carrier.label}.\n\n⚠️ This does NOT cancel the parcel at ${existing.label}. Cancel it manually in ${existing.label}'s dashboard to avoid duplicate delivery / COD collection.`;
      if (!window.confirm(confirmMsg)) return;
    }

    setSubmittingCarrier(carrier.slug);
    try {
      const payload = {
        carrier: carrier.slug,
        nom_client: `${order.first_name || order.firstName || ''} ${order.last_name || order.lastName || ''}`.trim() || 'Client',
        telephone: order.phone || "",
        adresse: order.address || order.commune || "", 
        commune: order.commune || "",
        code_wilaya: parseInt((order.wilaya || "").split("-")[0].trim()) || 16,
        montant: Number(order.total || 0),
        type: 1, 
        reference: order.id,
        produit: formatEcotrackProduit(order.items || []),
        boutique: "Ben's Supplements",
        stop_desk: (order.delivery_type === 'desk' || (order as any).deliveryType === 'desk' || String(order.delivery_type || '').includes('desk')) ? 1 : 0
      };

      const res = await fetch('/api/ecotrack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        const trackingCode: string = data?.data?.tracking || data?.data?.tracking_id || "";
        if (data.savedToDb === false) {
          showToast?.(
            data.warning || `${carrier.label} parcel created (tracking: ${trackingCode || 'unknown'}), but saving to database failed. Run sql/orders_delivery_carrier.sql in Supabase.`,
            'error'
          );
        } else if (trackingCode) {
          const patch: Partial<Order> = { delivery_carrier: carrier.slug, carrier_tracking_id: trackingCode };
          if (carrier.slug === 'packers') patch.packers_tracking_id = trackingCode;
          setSelectedOrder(prev => prev && prev.id === order.id ? { ...prev, ...patch } : prev);
          onOrderPatch?.(order.id, patch);
          showToast?.(`Added to ${carrier.label} — tracking ${trackingCode}`, 'success');
        } else {
          showToast?.(`Sent to ${carrier.label}, but no tracking number was returned. Check your ${carrier.label} dashboard.`, 'info');
        }
      } else {
        let errorMsg = data?.error || `Unknown ${carrier.label} error (HTTP ${res.status})`;
        if (data?.details && typeof data.details === 'object') {
          const msgs: string[] = [];
          for (const [key, val] of Object.entries(data.details)) {
            if (Array.isArray(val)) {
              msgs.push(`${key}: ${val.join(', ')}`);
            } else if (typeof val === 'string') {
              msgs.push(`${key}: ${val}`);
            }
          }
          if (msgs.length > 0) {
            errorMsg = `${carrier.label} Validation: ${msgs.join(' | ')}`;
          }
        }
        showToast?.(errorMsg, 'error');
        console.error(`${carrier.label} error details:`, data?.details);
      }
    } catch (err: any) {
      showToast?.(`Failed to send to ${carrier.label}: ${err.message}`, 'error');
    } finally {
      setSubmittingCarrier(null);
    }
  };

  const handlePrintInvoice = (o: Order) => {
    const printWindow = window.open('', '_blank', 'width=800,height=700');
    if (!printWindow) {
      alert("Pop-up blocked! Please allow pop-ups to print receipts.");
      return;
    }

    const custName = `${o.first_name || o.firstName || ''} ${o.last_name || o.lastName || ''}`.trim() || 'Valued Customer';
    const dateStr = o.date || o.created_at ? new Date(o.date || o.created_at || '').toLocaleString('fr-FR') : new Date().toLocaleDateString();

    const itemsHtml = (o.items || []).map(it => {
      const rawU = Number(it.unitPrice || it.unit_price || it.price || 0);
      let uPrice = rawU;
      if (uPrice < 0) {
        const prod = products.find(p => p.id === (it.productId || it.product_id) || p.name === (it.name || it.product_name));
        if (prod) {
          const base = Number(prod.price) || (prod.variants?.[0]?.price ? Number(prod.variants[0].price) : 0);
          const disc = Number(prod.discount) || 0;
          uPrice = disc > 0 ? (disc <= 100 ? Math.max(0, Math.round(base * (1 - disc / 100))) : Math.max(0, Math.round(base - disc))) : base;
        } else {
          uPrice = Math.abs(rawU);
        }
      }
      const lTotal = (Number(it.lineTotal || it.line_total) && Number(it.lineTotal || it.line_total) > 0) ? Number(it.lineTotal || it.line_total) : ((it.qty || 1) * uPrice);
      return `
        <tr>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;"><strong>${it.name || it.product_name || '—'}</strong></td>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;">${it.flavor || '—'}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;">${it.variant || '—'}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:center;">${it.qty || 1}</td>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:right;">${uPrice.toLocaleString()} DA</td>
          <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:bold;">${lTotal.toLocaleString()} DA</td>
        </tr>
      `;
    }).join('');

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Invoice - ${o.id}</title>
        <style>
          body { font-family: 'Inter', system-ui, sans-serif; padding: 30px; color: #0f172a; line-height: 1.5; }
          .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #cbd5e1; padding-bottom: 15px; margin-bottom: 20px; }
          .logo { font-size: 24px; font-weight: 900; color: #dc2626; letter-spacing: -0.5px; }
          .sub { font-size: 12px; color: #64748b; }
          .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; background: #f8fafc; padding: 16px; border-radius: 10px; margin-bottom: 20px; border: 1px solid #e2e8f0; }
          .grid-item { font-size: 13px; }
          .label { color: #64748b; font-size: 11px; text-transform: uppercase; font-weight: 700; display: block; margin-bottom: 2px; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 13px; }
          th { background: #f1f5f9; padding: 10px 8px; text-align: left; font-size: 11px; text-transform: uppercase; color: #475569; font-weight: 800; border-bottom: 1px solid #cbd5e1; }
          .summary { float: right; width: 300px; font-size: 13px; margin-top: 10px; background: #f8fafc; padding: 16px; border-radius: 10px; border: 1px solid #e2e8f0; }
          .summary-row { display: flex; justify-content: space-between; padding: 4px 0; }
          .total-row { border-top: 2px solid #0f172a; padding-top: 8px; font-weight: 900; font-size: 16px; color: #0f172a; margin-top: 4px; }
          .no-print { margin-bottom: 20px; text-align: right; }
          .btn-print { padding: 10px 20px; background: #dc2626; color: white; border: none; border-radius: 8px; font-weight: bold; cursor: pointer; font-size: 13px; shadow: 0 2px 4px rgba(0,0,0,0.1); }
          @media print { .no-print { display: none !important; } }
        </style>
      </head>
      <body>
        <div class="no-print">
          <button class="btn-print" onclick="window.print()">🖨️ Print Invoice / Save PDF</button>
        </div>
        <div class="header">
          <div>
            <div class="logo">BYBENS Supplements</div>
            <div class="sub">Premium Storefront & Distribution</div>
          </div>
          <div style="text-align: right;">
            <div style="font-weight: 900; font-size: 18px; color: #0f172a;">INVOICE #${o.id}</div>
            <div class="sub">Date: ${dateStr}</div>
          </div>
        </div>

        <div class="grid">
          <div class="grid-item">
            <span class="label">Customer Name</span>
            <strong>${custName}</strong>
          </div>
          <div class="grid-item">
            <span class="label">Phone Contact</span>
            <strong>${o.phone || '—'}</strong>
          </div>
          <div class="grid-item">
            <span class="label">Wilaya & Commune</span>
            <strong>${o.wilaya || '—'} ${o.commune ? `(${o.commune})` : ''}</strong>
          </div>
          <div class="grid-item">
            <span class="label">Delivery Address</span>
            <strong>${o.address || '—'}</strong>
          </div>
          <div class="grid-item">
            <span class="label">Delivery Option</span>
            <strong>${o.delivery_type === 'home' || o.deliveryType === 'home' ? '🏠 Home Delivery' : '📦 Office Pickup'}</strong>
          </div>
          <div class="grid-item">
            <span class="label">Order Source</span>
            <strong>${o.source || 'Storefront'}</strong>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>Product</th>
              <th>Flavor</th>
              <th>Variant</th>
              <th style="text-align:center">Qty</th>
              <th style="text-align:right">Unit Price</th>
              <th style="text-align:right">Line Total</th>
            </tr>
          </thead>
          <tbody>
            ${itemsHtml}
          </tbody>
        </table>

        <div class="summary">
          <div class="summary-row">
            <span>Subtotal:</span>
            <span>${Number(o.subtotal || o.total || 0).toLocaleString()} DA</span>
          </div>
          ${Number(o.delivery_cost || o.deliveryCost || 0) > 0 ? `
            <div class="summary-row">
              <span>Delivery Fee:</span>
              <span>${Number(o.delivery_cost || o.deliveryCost || 0).toLocaleString()} DA</span>
            </div>
          ` : ''}
          ${Number(o.promoDiscount || (o as any).promo_discount || 0) > 0 ? `
            <div class="summary-row" style="color:#16a34a;">
              <span>Discount (${o.promoCode || (o as any).promo_code || 'PROMO'}):</span>
              <span>-${Number(o.promoDiscount || (o as any).promo_discount || 0).toLocaleString()} DA</span>
            </div>
          ` : ''}
          <div class="summary-row total-row">
            <span>Total:</span>
            <span>${Number(o.total || 0).toLocaleString()} DA</span>
          </div>
        </div>
      </body>
      </html>
    `;

    printWindow.document.write(htmlContent);
    printWindow.document.close();
  };

  const normStatus = (s?: string) => {
    if (!s || s === 'pending' || s === 'waiting') return 'waiting';
    return s;
  };

  // 1. Base active sales (excluding ONLY POS Unpaid & Credit Sales)
  const baseActiveOrders = orders.filter(o => {
    const pm = getDerivedPaymentStatus(o);
    const isPosCredit = getSourceType(o.source) === 'pos' && (o.status === 'unpaid' || pm === 'unpaid' || o.is_unpaid === true);
    return !isPosCredit;
  });

  // 2. Orders filtered by Source
  const sourceFilteredOrders = baseActiveOrders.filter(o => {
    if (selectedSource === 'all') return true;
    return getSourceType(o.source) === selectedSource.toLowerCase();
  });

  // 3. Final Orders filtered by Source + Status + Search Query
  const filteredOrders = sourceFilteredOrders.filter(o => {
    const pm = getDerivedPaymentStatus(o);
    if (selectedStatus === 'debt') {
      return pm === 'partial' || (pm === 'unpaid' && (o.total || 0) > 0);
    }
    if (selectedStatus !== 'all' && normStatus(o.status) !== selectedStatus) return false;
    if (!searchQuery.trim()) return true;

    const q = searchQuery.toLowerCase().trim();
    const id = (o.id || '').toLowerCase();
    const name = `${o.first_name || o.firstName || ''} ${o.last_name || o.lastName || ''}`.toLowerCase();
    const phone = (o.phone || '').toLowerCase();
    const source = (o.source || '').toLowerCase();

    return id.includes(q) || name.includes(q) || phone.includes(q) || source.includes(q);
  });

  // Checkbox Selection Helpers
  const isAllSelected = filteredOrders.length > 0 && filteredOrders.every(o => selectedOrderIds.includes(o.id));

  const toggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedOrderIds([]);
    } else {
      setSelectedOrderIds(filteredOrders.map(o => o.id));
    }
  };

  const toggleSelectOrder = (id: string) => {
    setSelectedOrderIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  // Bulk Operations
  const handleBulkStatusChange = async (newStatus: Order['status']) => {
    if (selectedOrderIds.length === 0) return;
    try {
      for (const id of selectedOrderIds) {
        await onUpdateStatus(id, newStatus);
      }
      setSelectedOrderIds([]);
    } catch (e) {
      console.error("Bulk status error", e);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedOrderIds.length === 0) return;
    if (!confirm(`Are you sure you want to delete ${selectedOrderIds.length} selected orders?`)) return;
    try {
      for (const id of selectedOrderIds) {
        await onDeleteOrder(id);
      }
      setSelectedOrderIds([]);
    } catch (e) {
      console.error("Bulk delete error", e);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Orders Manager</h1>
          <p className="text-xs text-slate-500 mt-0.5">Track POS checkout sales, store orders, status updates, and net benefits.</p>
        </div>
        <button
          onClick={openAddOrder}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-sm font-bold shadow-sm transition-colors self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add Order
        </button>
      </div>

      {isAddOrderOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm" onClick={(e) => { if (e.target === e.currentTarget) closeAddOrder(); }}>
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[calc(100dvh-1rem)] sm:max-h-[92vh] overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Add New Order</h2>
                <p className="text-xs text-slate-500 mt-0.5">Manual order (same fields as storefront). Saved as unpaid + waiting list.</p>
              </div>
              <button onClick={closeAddOrder} className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50/60">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">Existing customer (optional)</label>
                <div className="relative">
                  <input
                    type="text"
                    value={newOrderCustomerQuery}
                    onChange={(e) => setNewOrderCustomerQuery(e.target.value)}
                    placeholder="Search by name or phone to autofill..."
                    className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  />
                  {newOrderCustomerQuery.trim() && newOrderCustomerResults.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-40 max-h-56 overflow-y-auto divide-y divide-slate-100">
                      {newOrderCustomerResults.map((c) => {
                        const name = (`${c.first_name || ''} ${c.last_name || ''}`.trim() || c.name || 'Customer');
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => pickNewOrderCustomer(c)}
                            className="w-full text-left p-2.5 hover:bg-slate-50 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 text-xs truncate">{name}</div>
                              <div className="text-[10px] text-slate-500 truncate">{[c.phone, c.wilaya, c.commune].filter(Boolean).join(' · ') || 'No details'}</div>
                            </div>
                            <span className="text-[10px] font-bold text-slate-500 shrink-0">Select</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 mt-2">Selecting a customer will autofill the fields below (you can still edit them).</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Full name *</label>
                  <input value={newOrderForm.firstName} onChange={e => setNewOrderField({ firstName: e.target.value })} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10" placeholder="Customer full name" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Phone number *</label>
                  <input value={newOrderForm.phone} onChange={e => setNewOrderField({ phone: e.target.value })} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10" placeholder="0XXXXXXXXX" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Wilaya</label>
                  <select
                    value={newOrderForm.wilaya}
                    onChange={e => setNewOrderField({ wilaya: e.target.value })}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                  >
                    <option value="">Select wilaya...</option>
                    {WILAYA_OPTIONS.map(w => (
                      <option key={w.code} value={w.label}>{w.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Commune</label>
                  <select
                    value={newOrderForm.commune}
                    onChange={e => setNewOrderField({ commune: e.target.value })}
                    disabled={!newOrderForm.wilaya}
                    className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10 disabled:opacity-60"
                  >
                    <option value="">{newOrderForm.wilaya ? 'Select commune...' : 'Select wilaya first'}</option>
                    {(() => {
                      const selected = WILAYA_OPTIONS.find(w => w.label === newOrderForm.wilaya || w.name === newOrderForm.wilaya || w.code === newOrderForm.wilaya);
                      return (selected?.communes || []).map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ));
                    })()}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Address</label>
                  <input value={newOrderForm.address} onChange={e => setNewOrderField({ address: e.target.value })} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10" placeholder="Street / address (optional)" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Delivery type</label>
                  <select value={newOrderForm.deliveryType} onChange={e => setNewOrderField({ deliveryType: e.target.value as 'home' | 'office' })} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10">
                    <option value="home">Home delivery</option>
                    <option value="office">Office / desk</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">Delivery price (DA)</label>
                    <input type="number" min={0} value={newOrderForm.deliveryCost} onChange={e => setNewOrderField({ deliveryCost: Math.max(0, Number(e.target.value) || 0) })} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10" />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">Discount (DA)</label>
                    <input type="number" min={0} value={newOrderForm.discount} onChange={e => setNewOrderField({ discount: Math.max(0, Number(e.target.value) || 0) })} className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10" />
                  </div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Order items *</h3>
                    <p className="text-[11px] text-slate-500">Search products/SKUs and add them to the order.</p>
                  </div>
                  <span className="text-xs font-bold text-slate-600">{newOrderItems.length} item(s)</span>
                </div>
                <div className="p-3 space-y-3">
                  <div className="relative">
                    <input
                      type="text"
                      value={newOrderQuery}
                      onChange={(e) => setNewOrderQuery(e.target.value)}
                      placeholder="Search inventory SKU or catalog product to add..."
                      className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900/10"
                    />
                    {newOrderQuery && (
                      <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-40 max-h-56 overflow-y-auto divide-y divide-slate-100">
                        {newOrderAddResults.length === 0 ? (
                          <div className="p-3 text-center text-slate-400 text-xs">No matches for "{newOrderQuery}"</div>
                        ) : (
                          newOrderAddResults.map((res, i) => (
                            <button
                              key={`${res.productId}-${i}`}
                              type="button"
                              onClick={() => addNewOrderItem(res)}
                              className="w-full text-left p-2.5 hover:bg-slate-50 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900 text-xs truncate">{res.name}</div>
                                <div className="text-[10px] text-slate-500">{[res.variant, res.flavor].filter(Boolean).join(' · ') || res.productId}</div>
                              </div>
                              <span className="text-[11px] font-bold text-slate-900 shrink-0">{Number(res.price).toLocaleString()} DA</span>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>

                  {newOrderItems.length === 0 ? (
                    <div className="p-4 text-center text-slate-400 text-xs border border-dashed border-slate-200 rounded-lg">No items added yet.</div>
                  ) : (
                    <div className="border border-slate-200 rounded-lg overflow-hidden divide-y divide-slate-100">
                      {newOrderItems.map((it, idx) => {
                        const up = lineUnitPrice(it);
                        const lTotal = up * (Number(it.qty) || 1);
                        return (
                          <div key={idx} className="flex items-center gap-2 p-2.5 bg-white">
                            <div className="flex-1 min-w-0">
                              <div className="font-bold text-slate-900 text-xs truncate">{it.name || it.product_name || '—'}</div>
                              <div className="text-[10px] text-slate-500">{[it.variant, it.flavor].filter(Boolean).join(' | ') || '—'} · {up.toLocaleString()} DA / unit</div>
                            </div>
                            <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden bg-white shrink-0">
                              <button type="button" onClick={() => newOrderItemQty(idx, -1)} className="px-2.5 py-1.5 hover:bg-slate-100 font-bold text-slate-600">-</button>
                              <span className="px-2 font-bold text-xs text-slate-900 min-w-[24px] text-center">{Number(it.qty) || 1}</span>
                              <button type="button" onClick={() => newOrderItemQty(idx, 1)} className="px-2.5 py-1.5 hover:bg-slate-100 font-bold text-slate-600">+</button>
                            </div>
                            <span className="font-bold text-slate-900 text-xs w-24 text-right shrink-0">{lTotal.toLocaleString()} DA</span>
                            <button type="button" onClick={() => removeNewOrderItem(idx)} className="text-rose-600 hover:text-rose-800 p-2 shrink-0" title="Remove item">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between text-sm"><span className="text-slate-600">Subtotal</span><span className="font-bold text-slate-900">{newOrderSubtotal.toLocaleString()} DA</span></div>
                <div className="flex items-center justify-between text-sm"><span className="text-slate-600">Delivery</span><span className="font-bold text-slate-900">{newOrderDeliveryCost.toLocaleString()} DA</span></div>
                <div className="flex items-center justify-between text-sm"><span className="text-slate-600">Discount</span><span className="font-bold text-rose-600">- {newOrderDiscount.toLocaleString()} DA</span></div>
                <div className="flex items-center justify-between text-base border-t border-slate-200 pt-2"><span className="font-bold text-slate-900">Total</span><span className="font-extrabold text-slate-900">{newOrderTotal.toLocaleString()} DA</span></div>
                <p className="text-[11px] text-slate-500 pt-1">Status: <span className="font-semibold text-amber-700">Waiting</span> · Payment: <span className="font-semibold text-rose-700">Unpaid</span></p>
              </div>
            </div>

            <div className="px-5 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
              <button type="button" onClick={closeAddOrder} disabled={isSavingNewOrder} className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-700 font-bold text-sm hover:bg-slate-50 disabled:opacity-50">Cancel</button>
              <button type="button" onClick={submitNewOrder} disabled={isSavingNewOrder} className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm disabled:opacity-50 inline-flex items-center gap-2">
                {isSavingNewOrder ? 'Saving...' : 'Create Order'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col gap-3 bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm">
        {/* Top Filter Row: Status Pills + Search Bar */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Status Pills */}
          <div className="flex flex-wrap items-center p-1 bg-slate-100/90 rounded-xl gap-1 thin-scrollbar overflow-x-auto">
            {['all', 'waiting', 'confirmed', 'shipping', 'delivered', 'canceled', 'debt'].map(st => {
              let count = 0;
              if (st === 'all') {
                count = baseActiveOrders.length;
              } else if (st === 'debt') {
                count = baseActiveOrders.filter(o => {
                  const pm = getDerivedPaymentStatus(o);
                  return pm === 'partial' || (pm === 'unpaid' && (o.total || 0) > 0);
                }).length;
              } else {
                count = baseActiveOrders.filter(o => normStatus(o.status) === st).length;
              }

              return (
                <button
                  key={st}
                  onClick={() => setSelectedStatus(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold capitalize whitespace-nowrap transition-all ${
                    selectedStatus === st 
                      ? 'bg-white text-slate-900 shadow-sm border border-slate-200/60' 
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/50'
                  }`}
                >
                  {st} ({count})
                </button>
              );
            })}
          </div>

          {/* Search Box */}
          <div className="relative w-full lg:w-72 shrink-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search Order ID, name, or phone..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-600/20"
            />
          </div>
        </div>

        {/* Bottom Filter Row: Source Filter Selector */}
        <div className="flex items-center gap-2 pt-2 border-t border-slate-100 flex-wrap">
          <span className="text-[11px] font-extrabold text-slate-400 uppercase tracking-wider flex items-center gap-1 shrink-0">
            <Filter className="w-3 h-3 text-slate-400" />
            <span>Order Source:</span>
          </span>
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100/80 rounded-xl">
            {[
              { id: 'all', label: 'All Sources', icon: '🌐', count: baseActiveOrders.length },
              { id: 'storefront', label: 'Storefront', icon: '🛒', count: baseActiveOrders.filter(o => getSourceType(o.source) === 'storefront').length },
              { id: 'pos', label: 'POS Checkout', icon: '🏪', count: baseActiveOrders.filter(o => getSourceType(o.source) === 'pos').length },
              { id: 'pre-order', label: 'Pre-Orders', icon: '📋', count: baseActiveOrders.filter(o => getSourceType(o.source) === 'pre-order').length }
            ].map(src => (
              <button
                key={src.id}
                onClick={() => setSelectedSource(src.id)}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap ${
                  selectedSource === src.id
                    ? 'bg-white text-slate-900 shadow-sm border border-slate-200'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <span>{src.icon}</span>
                <span>{src.label}</span>
                <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-black ${
                  selectedSource === src.id ? 'bg-slate-100 text-slate-900' : 'bg-slate-200/80 text-slate-600'
                }`}>
                  {src.count}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Orders View: Desktop Table + Mobile Cards */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden relative">
        {/* Mobile Cards View (shown on screens < md) */}
        <div className="block md:hidden divide-y divide-slate-100">
          {/* Mobile Select All Bar */}
          {filteredOrders.length > 0 && (
            <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
              <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={isAllSelected}
                  onChange={toggleSelectAll}
                  className="w-4 h-4 rounded border-slate-300 text-red-600 focus:ring-red-500"
                />
                <span>Select All Orders ({filteredOrders.length})</span>
              </label>
              {selectedOrderIds.length > 0 && (
                <span className="text-[11px] font-black text-red-700 bg-red-50 px-2 py-0.5 rounded-full border border-red-200">
                  {selectedOrderIds.length} selected
                </span>
              )}
            </div>
          )}

          {filteredOrders.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs">
              No orders found matching your filters.
            </div>
          ) : (
            filteredOrders.map(o => {
              const profit = calculateOrderProfit(o, inventoryItems, products, defaultEurRate);
              const custName = `${o.first_name || o.firstName || ''} ${o.last_name || o.lastName || ''}`.trim() || 'POS Customer';
              const sLower = (o.source || '').toLowerCase();
              const isSelected = selectedOrderIds.includes(o.id);

              return (
                <div key={o.id} className={`p-4 space-y-3 transition-colors ${isSelected ? 'bg-red-50/40' : 'hover:bg-slate-50/60'}`}>
                  {/* Top row: Checkbox, Order ID, Source badge & Date */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectOrder(o.id)}
                        className="w-4 h-4 rounded border-slate-300 text-red-600 focus:ring-red-500 shrink-0"
                      />
                      <span className="font-black text-slate-900 text-sm truncate max-w-[45%]">{o.id}</span>
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold inline-flex items-center gap-1 border shrink-0 ${
                        sLower === 'pre-order'
                          ? 'bg-amber-50 text-amber-900 border-amber-200'
                          : sLower === 'pos'
                          ? 'bg-indigo-50 text-indigo-900 border-indigo-200'
                          : 'bg-emerald-50 text-emerald-900 border-emerald-200'
                      }`}>
                        <span>{sLower === 'pre-order' ? '📋' : sLower === 'pos' ? '🏪' : '🛒'}</span>
                        <span>{o.source || 'Storefront'}</span>
                      </span>
                    </div>

                    <span className="text-[10px] font-bold text-slate-400">
                      {o.date || o.created_at ? new Date(o.date || o.created_at || '').toLocaleDateString() : '—'}
                    </span>
                  </div>

                  {/* Customer Info & Financials */}
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100 gap-2 flex-wrap">
                    <div className="min-w-0 flex-1 pr-2">
                      <div className="font-bold text-slate-900">{custName}</div>
                      <PhoneContactAction
                        phone={o.phone}
                        customerName={custName}
                        message={WhatsAppTemplates.orderStatus(custName, o.id, o.status, Number(o.total || 0))}
                        className="mt-1"
                        hideActions
                      />
                    </div>

                    <div className="text-right">
                      <div className="font-black text-sm text-slate-900">{Number(o.total || 0).toLocaleString()} DA</div>
                      <div className={`text-[10px] font-bold ${profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                        Net: {profit >= 0 ? '+' : ''}{Math.round(profit).toLocaleString()} DA
                      </div>
                    </div>
                  </div>

                  {/* Status & Actions Row */}
                  <div className="flex items-center justify-between pt-2 border-t border-slate-100 gap-2 flex-wrap">
                    <select
                      value={o.status || 'waiting'}
                      onChange={(e) => onUpdateStatus(o.id, e.target.value as Order['status'])}
                      className={`text-[11px] font-bold px-2.5 py-1.5 rounded-xl border focus:outline-none transition-all ${
                        o.status === 'delivered' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' :
                        o.status === 'confirmed' ? 'bg-blue-50 text-blue-800 border-blue-200' :
                        o.status === 'shipping' ? 'bg-purple-50 text-purple-800 border-purple-200' :
                        o.status === 'waiting' ? 'bg-amber-50 text-amber-800 border-amber-200' :
                        'bg-rose-50 text-rose-800 border-rose-200'
                      }`}
                    >
                      <option value="waiting">⏳ Waiting</option>
                      <option value="confirmed">✓ Confirmed</option>
                      <option value="shipping">🚚 Shipping</option>
                      <option value="delivered">✅ Delivered</option>
                      <option value="canceled">❌ Canceled</option>
                    </select>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => { setSelectedOrder(o); cancelEditingItems(); }}
                        className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] rounded-xl flex items-center gap-1 transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Details</span>
                      </button>
                      <button
                        onClick={() => {
                          if (confirm(`Delete order [${o.id}]?`)) onDeleteOrder(o.id);
                        }}
                        className="p-2 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-xl transition-colors"
                        title="Delete order"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop Table View (shown on screens >= md) */}
        <div className="hidden md:block overflow-x-auto thin-scrollbar pb-2 relative">
          <table className="w-full text-xs text-left text-slate-700 table-auto">
            <thead className="bg-white/95 backdrop-blur-sm text-slate-500 font-bold border-b border-slate-200 uppercase tracking-wider text-[10px] sticky top-0 z-10 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
              <tr>
                <th className="py-3 px-2 w-8 text-center border-b border-slate-200">
                  <input
                    type="checkbox"
                    checked={isAllSelected}
                    onChange={toggleSelectAll}
                    className="w-3.5 h-3.5 rounded border-slate-300 text-red-600 focus:ring-red-500 cursor-pointer"
                  />
                </th>
                <th className="py-3 px-2 border-b border-slate-200">Order ID</th>
                <th className="py-3 px-2 border-b border-slate-200">Customer</th>
                <th className="py-3 px-2 border-b border-slate-200">Phone</th>
                <th className="py-3 px-2 border-b border-slate-200">Wilaya</th>
                <th className="py-3 px-2 border-b border-slate-200">Address</th>
                <th className="py-3 px-2 text-center border-b border-slate-200">Items</th>
                <th className="py-3 px-2 text-right border-b border-slate-200">Total</th>
                <th className="py-3 px-2 text-right border-b border-slate-200">Est. Net</th>
                <th className="py-3 px-2 border-b border-slate-200">Source</th>
                <th className="py-3 px-2 border-b border-slate-200">Date</th>
                <th className="py-3 px-2 border-b border-slate-200">Payment</th>
                <th className="py-3 px-2 border-b border-slate-200">Status</th>
                <th className="py-3 px-2 text-center border-b border-slate-200">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredOrders.map(o => {
                const profit = calculateOrderProfit(o, inventoryItems, products, defaultEurRate);
                const custName = `${o.first_name || o.firstName || ''} ${o.last_name || o.lastName || ''}`.trim() || 'POS Customer';
                const sLower = (o.source || '').toLowerCase();
                const isSelected = selectedOrderIds.includes(o.id);
                const itemCount = Array.isArray(o.items) ? o.items.length : 0;
                const formattedDate = o.date || o.created_at ? new Date(o.date || o.created_at || '').toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) : '—';
                const displayId = o.id.length > 14 ? `${o.id.slice(0, 12)}…` : o.id;

                return (
                  <tr key={o.id} className={`transition-colors ${isSelected ? 'bg-red-50/50' : 'hover:bg-slate-50/80'}`}>
                    <td className="py-2.5 px-1.5 text-center">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectOrder(o.id)}
                        className="w-3.5 h-3.5 rounded border-slate-300 text-red-600 focus:ring-red-500 cursor-pointer"
                      />
                    </td>
                    <td className="py-2.5 px-2 font-bold text-slate-900 font-mono text-[11px] whitespace-nowrap" title={o.id}>
                      {displayId}
                    </td>
                    <td className="py-2.5 px-2 font-semibold text-slate-900 max-w-[110px] truncate" title={custName}>
                      {custName}
                    </td>
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      <PhoneContactAction
                        phone={o.phone}
                        customerName={custName}
                        message={WhatsAppTemplates.orderStatus(custName, o.id, o.status, Number(o.total || 0))}
                        hideActions
                      />
                    </td>
                    <td className="py-2.5 px-2 font-medium text-slate-800 max-w-[90px] truncate" title={o.wilaya || ''}>
                      {o.wilaya || '—'}
                    </td>
                    <td className="py-2.5 px-2 max-w-[100px] truncate text-slate-600" title={o.address || o.commune || ''}>
                      {o.address || o.commune || '—'}
                    </td>
                    <td className="py-2.5 px-1.5 text-center font-bold text-slate-700">{itemCount}</td>
                    <td className="py-2.5 px-2 font-bold text-slate-900 whitespace-nowrap text-right">{Number(o.total || 0).toLocaleString()} DA</td>
                    <td className={`py-2.5 px-2 font-bold whitespace-nowrap text-right ${profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {profit >= 0 ? '+' : ''}{Math.round(profit).toLocaleString()} DA
                    </td>
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold inline-flex items-center gap-1 border ${
                        sLower === 'pre-order'
                          ? 'bg-amber-50 text-amber-900 border-amber-200/80'
                          : sLower === 'pos'
                          ? 'bg-indigo-50 text-indigo-900 border-indigo-200/80'
                          : 'bg-emerald-50 text-emerald-900 border-emerald-200/80'
                      }`}>
                        <span>
                          {sLower === 'pre-order' ? '📋' : sLower === 'pos' ? '🏪' : '🛒'}
                        </span>
                        <span>{o.source || 'Storefront'}</span>
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-slate-500 font-medium whitespace-nowrap">{formattedDate}</td>
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      {(() => {
                        const pm = getDerivedPaymentStatus(o);
                        const pAmt = Number(o.paid_amount) || 0;
                        const tAmt = Number(o.total) || 0;
                        if (pm === 'paid') return <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-50 text-emerald-900 border border-emerald-200/80">Paid</span>;
                        if (pm === 'partial') return <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-50 text-amber-900 border border-amber-200/80">Partial (Debt: {(tAmt - pAmt).toLocaleString()})</span>;
                        return <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-rose-50 text-rose-900 border border-rose-200/80">Unpaid</span>;
                      })()}
                    </td>
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      <select
                        value={o.status || 'waiting'}
                        onChange={(e) => onUpdateStatus(o.id, e.target.value as Order['status'])}
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-xl border focus:outline-none transition-colors ${
                          o.status === 'delivered' ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100' :
                          o.status === 'confirmed' ? 'bg-blue-50 text-blue-800 border-blue-200 hover:bg-blue-100' :
                          o.status === 'shipping' ? 'bg-purple-50 text-purple-800 border-purple-200 hover:bg-purple-100' :
                          o.status === 'waiting' ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100' :
                          'bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100'
                        }`}
                      >
                        <option value="waiting">Waiting</option>
                        <option value="confirmed">Confirmed</option>
                        <option value="shipping">Shipping</option>
                        <option value="delivered">Delivered</option>
                        <option value="canceled">Canceled</option>
                      </select>
                    </td>
                    <td className="py-2.5 px-2 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1">
                        {o.phone && (
                          <a
                            href={getWhatsAppUrl(
                              o.phone,
                              WhatsAppTemplates.orderConfirmationRequest(
                                `${o.first_name || o.firstName || ''}`,
                                o.id,
                                formatOrderShortSummary(o.items || []),
                                Number(o.total || 0),
                                o.wilaya || ''
                              )
                            )}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded-lg transition-colors border border-emerald-200/80"
                            title="Ask Customer Order Confirmation via WhatsApp"
                          >
                            <MessageCircle className="w-3.5 h-3.5 text-emerald-600 fill-emerald-600/20" />
                          </a>
                        )}
                        <button
                          onClick={() => { setSelectedOrder(o); cancelEditingItems(); }}
                          className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors"
                          title="View Full Order Details"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => {
                            if (confirm(`Delete order [${o.id}]?`)) onDeleteOrder(o.id);
                          }}
                          className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg transition-colors"
                          title="Delete Order"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Floating Bulk Action Bar for Orders */}
      {selectedOrderIds.length > 0 && (
        <div className="fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] md:bottom-6 left-1/2 -translate-x-1/2 z-40 bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-2xl border border-slate-700 flex items-center justify-between gap-3 max-w-lg w-[92vw] animate-in slide-in-from-bottom-4 flex-wrap">
          <span className="text-xs font-black bg-red-600 px-2.5 py-1 rounded-lg shrink-0">
            {selectedOrderIds.length} Selected
          </span>

          <div className="flex items-center gap-2 flex-1 justify-end">
            <select
              onChange={(e) => {
                if (e.target.value) {
                  handleBulkStatusChange(e.target.value as Order['status']);
                  e.target.value = '';
                }
              }}
              className="bg-slate-800 text-white font-bold text-xs px-3 py-1.5 rounded-xl border border-slate-700 focus:outline-none cursor-pointer"
            >
              <option value="">Bulk Set Status...</option>
              <option value="waiting">⏳ Waiting</option>
              <option value="confirmed">✓ Confirmed</option>
              <option value="shipping">🚚 Shipping</option>
              <option value="delivered">✅ Delivered</option>
              <option value="canceled">❌ Canceled</option>
            </select>

            <button
              onClick={handleBulkDelete}
              className="px-3 py-1.5 bg-rose-600/90 hover:bg-rose-600 text-white font-bold text-xs rounded-xl flex items-center gap-1 transition-colors shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Delete</span>
            </button>
          </div>

          <button
            onClick={() => setSelectedOrderIds([])}
            className="text-slate-400 hover:text-white p-1 rounded-lg shrink-0"
            title="Clear Selection"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ── ORDER DETAILS MODAL ── */}
      {selectedOrder && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-2xl w-full max-h-[calc(100dvh-1rem)] sm:max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-100 shrink-0 bg-white z-10">
              <h3 className="font-bold text-slate-900 text-base">Order Details — {selectedOrder.id}</h3>
              <button onClick={() => { setSelectedOrder(null); cancelEditingItems(); }} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-5 text-xs overflow-y-auto flex-1 thin-scrollbar">
              {/* Customer Info */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <span className="text-slate-400 font-medium text-[11px] block">Customer Name</span>
                  <strong className="text-slate-900 text-xs">{selectedOrder.first_name || selectedOrder.firstName} {selectedOrder.last_name || selectedOrder.lastName}</strong>
                </div>

                <div>
                  <span className="text-slate-400 font-medium text-[11px] block mb-1">Phone / WhatsApp Contact</span>
                  <PhoneContactAction
                    phone={selectedOrder.phone}
                    customerName={`${selectedOrder.first_name || selectedOrder.firstName || ''} ${selectedOrder.last_name || selectedOrder.lastName || ''}`}
                    message={WhatsAppTemplates.orderStatus(
                      `${selectedOrder.first_name || selectedOrder.firstName || ''}`,
                      selectedOrder.id,
                      selectedOrder.status,
                      Number(selectedOrder.total || 0)
                    )}
                  />
                </div>

                <div>
                  <span className="text-slate-400 font-medium text-[11px] block">Wilaya</span>
                  <strong className="text-slate-900 text-xs">{selectedOrder.wilaya || '—'}</strong>
                </div>

                <div>
                  <span className="text-slate-400 font-medium text-[11px] block">Commune</span>
                  <strong className="text-slate-900 text-xs">{selectedOrder.commune || '—'}</strong>
                </div>

                <div className="sm:col-span-2">
                  <span className="text-slate-400 font-medium text-[11px] block">Delivery Address</span>
                  <strong className="text-slate-900 text-xs">{selectedOrder.address || '—'}</strong>
                </div>

                <div>
                  <span className="text-slate-400 font-medium text-[11px] block">Delivery Option</span>
                  <strong className="text-slate-900 text-xs">
                    {selectedOrder.delivery_type === 'home' || selectedOrder.deliveryType === 'home' 
                      ? '🏠 Home Delivery' 
                      : '📦 Office Pickup / Stop-Desk'}
                  </strong>
                </div>

                <div>
                  <span className="text-slate-400 font-medium text-[11px] block">Order Source</span>
                  <strong className="text-slate-900 text-xs">{selectedOrder.source || 'Storefront'}</strong>
                </div>

                <div>
                  <span className="text-slate-400 font-medium text-[11px] block">Order Date</span>
                  <strong className="text-slate-900 text-xs">
                    {selectedOrder.date || selectedOrder.created_at ? new Date(selectedOrder.date || selectedOrder.created_at || '').toLocaleString('fr-FR') : '—'}
                  </strong>
                </div>
              </div>

              {/* WhatsApp Confirmation Request Button */}
              {selectedOrder.phone && (
                <a
                  href={getWhatsAppUrl(
                    selectedOrder.phone,
                    WhatsAppTemplates.orderConfirmationRequest(
                      `${selectedOrder.first_name || selectedOrder.firstName || ''}`,
                      selectedOrder.id,
                      formatOrderShortSummary(selectedOrder.items || []),
                      Number(selectedOrder.total || 0),
                      selectedOrder.wilaya || ''
                    )
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white p-3 rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer border border-emerald-500"
                  title="Contact customer on WhatsApp to confirm order before dispatching"
                >
                  <MessageCircle className="w-4 h-4 fill-white/20" />
                  <span>Ask Customer Order Confirmation via WhatsApp 💬</span>
                </a>
              )}

              {/* Structured Order Summary Card */}
              <OrderSummaryBox items={selectedOrder.items || []} />

              {/* Items */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h4 className="font-bold text-slate-900">Ordered Items</h4>
                  {!editingItems && (
                    <button
                      onClick={startEditingItems}
                      className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg font-bold text-xs transition-colors flex items-center gap-1.5"
                      title="Add, remove or change quantities in this order"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit Items</span>
                    </button>
                  )}
                </div>

                {editingItems ? (
                  <div className="space-y-2">
                    <div className="border border-emerald-200 rounded-xl overflow-hidden bg-emerald-50/30">
                      {editItems.length === 0 ? (
                        <div className="p-4 text-center text-slate-400 text-xs">No items — add a product below.</div>
                      ) : (
                        editItems.map((it, idx) => {
                          const up = lineUnitPrice(it);
                          const lTotal = up * (Number(it.qty) || 1);
                          return (
                            <div key={idx} className="flex items-center gap-2 p-2.5 border-b border-emerald-100 last:border-0 bg-white/70">
                              <div className="flex-1 min-w-0">
                                <div className="font-bold text-slate-900 text-xs truncate">{it.name || it.product_name || '—'}</div>
                                <div className="text-[10px] text-slate-500">
                                  {[it.variant, it.flavor].filter(Boolean).join(' | ') || '—'} · {up.toLocaleString()} DA / unit
                                </div>
                              </div>
                              <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden bg-white shrink-0">
                                <button onClick={() => editItemQty(idx, -1)} className="px-3 py-2 hover:bg-slate-100 font-bold text-slate-600">−</button>
                                <span className="px-2 font-bold text-xs text-slate-900">{Number(it.qty) || 1}</span>
                                <button onClick={() => editItemQty(idx, 1)} className="px-3 py-2 hover:bg-slate-100 font-bold text-slate-600">+</button>
                              </div>
                              <span className="font-bold text-slate-900 text-xs w-20 text-right shrink-0">{lTotal.toLocaleString()} DA</span>
                              <button onClick={() => removeEditItem(idx)} className="text-rose-600 hover:text-rose-800 p-2 shrink-0" title="Remove item">
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          );
                        })
                      )}
                    </div>

                    {/* Add product / SKU picker */}
                    <div className="relative">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={addQuery}
                          onChange={(e) => setAddQuery(e.target.value)}
                          placeholder="Search inventory SKU or catalog product to add..."
                          className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                        />
                        {addQuery && (
                          <button onClick={() => setAddQuery('')} className="text-slate-400 hover:text-slate-600 p-2">
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                      {addQuery && (
                        <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-40 max-h-52 overflow-y-auto divide-y divide-slate-100">
                          {editAddResults.length === 0 ? (
                            <div className="p-3 text-center text-slate-400 text-[11px]">No matches for "{addQuery}"</div>
                          ) : (
                            editAddResults.map((res, i) => (
                              <button
                                key={`${res.productId}-${i}`}
                                onClick={() => addPickResult(res)}
                                className="w-full text-left p-2.5 hover:bg-emerald-50 flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="font-bold text-slate-900 text-xs truncate">{res.name}</div>
                                  <div className="text-[10px] text-slate-500">{res.productId}</div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <span className="text-[10px] font-bold text-slate-600">{res.variant}</span>
                                  <span className="text-[11px] font-bold text-slate-900">{res.price.toLocaleString()} DA</span>
                                </div>
                              </button>
                            ))
                          )}
                        </div>
                      )}
                    </div>

                    {/* Save / Cancel */}
                    <div className="flex gap-2 pt-1">
                      <button
                        onClick={saveEditingItems}
                        disabled={!editChanged || isSavingItems}
                        className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-xl text-xs flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Check className="w-4 h-4" />
                        <span>{isSavingItems ? 'Saving...' : 'Save Changes'}</span>
                      </button>
                      <button
                        onClick={cancelEditingItems}
                        className="py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition-colors"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-xl overflow-x-auto">
                    <table className="w-full text-xs text-left min-w-[520px]">
                      <thead className="bg-slate-100 font-bold text-slate-600">
                        <tr>
                          <th className="p-2.5">Product</th>
                          <th className="p-2.5">Flavor</th>
                          <th className="p-2.5">Variant</th>
                          <th className="p-2.5 text-center">Qty</th>
                          <th className="p-2.5 text-right">Unit Price</th>
                          <th className="p-2.5 text-right">Line Total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(selectedOrder.items || []).map((it, idx) => {
                          const rawU = Number(it.unitPrice || it.unit_price || it.price || 0);
                          let uPrice = rawU;
                          if (uPrice < 0) {
                            const prod = products.find(p => p.id === (it.productId || it.product_id) || p.name === (it.name || it.product_name));
                            if (prod) {
                              const base = Number(prod.price) || (prod.variants?.[0]?.price ? Number(prod.variants[0].price) : 0);
                              const disc = Number(prod.discount) || 0;
                              uPrice = disc > 0 ? (disc <= 100 ? Math.max(0, Math.round(base * (1 - disc / 100))) : Math.max(0, Math.round(base - disc))) : base;
                            } else {
                              uPrice = Math.abs(rawU);
                            }
                          }
                          const lTotal = (Number(it.lineTotal || it.line_total) && Number(it.lineTotal || it.line_total) > 0) ? Number(it.lineTotal || it.line_total) : ((it.qty || 1) * uPrice);
                          return (
                            <tr key={idx}>
                              <td className="p-2.5 font-bold">{it.name || it.product_name || '—'}</td>
                              <td className="p-2.5">{it.flavor || '—'}</td>
                              <td className="p-2.5">{it.variant || '—'}</td>
                              <td className="p-2.5 text-center font-bold">{it.qty || 1}</td>
                              <td className="p-2.5 text-right">{uPrice.toLocaleString()} DA</td>
                              <td className="p-2.5 text-right font-bold">{lTotal.toLocaleString()} DA</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Summary */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
                {(selectedOrder.source || '').toLowerCase().includes('pre order') ? (
                  <>
                    <div className="flex justify-between text-slate-600">
                      <span>Subtotal (Items + Delivery)</span>
                      <span className="font-bold">{Number(editTotals ? editTotals.total : (selectedOrder.total || selectedOrder.subtotal || 0)).toLocaleString()} DA</span>
                    </div>
                    {Number(selectedOrder.delivery_cost || selectedOrder.deliveryCost || 0) > 0 && (
                      <div className="flex justify-between text-slate-400 text-[11px]">
                        <span>Delivery Fee</span>
                        <span>{Number(selectedOrder.delivery_cost || selectedOrder.deliveryCost || 0).toLocaleString()} DA (Included)</span>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="flex justify-between text-slate-600">
                      <span>Subtotal</span>
                      <span className="font-bold">{Number(editTotals ? editTotals.subtotal : (selectedOrder.subtotal || 0)).toLocaleString()} DA</span>
                    </div>
                    {Number(selectedOrder.delivery_cost || selectedOrder.deliveryCost || 0) > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span>Delivery Fee ({selectedOrder.delivery_type === 'home' || selectedOrder.deliveryType === 'home' ? 'Home' : 'Office'})</span>
                        <span>{Number(selectedOrder.delivery_cost || selectedOrder.deliveryCost || 0).toLocaleString()} DA</span>
                      </div>
                    )}
                  </>
                )}

                {(Number(selectedOrder.promoDiscount || (selectedOrder as any).promo_discount || 0) > 0 || selectedOrder.promoCode || (selectedOrder as any).promo_code) && (
                  <div className="flex justify-between text-emerald-600 font-medium">
                    <span>Promo Discount ({selectedOrder.promoCode || (selectedOrder as any).promo_code || 'PROMO'})</span>
                    <span>-{Number(selectedOrder.promoDiscount || (selectedOrder as any).promo_discount || 0).toLocaleString()} DA</span>
                  </div>
                )}

                <div className="flex justify-between text-slate-900 font-black text-sm pt-2 border-t border-slate-200">
                  <span>{editingItems ? 'Total (Preview)' : 'Total'}</span>
                  <span>{Number(editTotals ? editTotals.total : (selectedOrder.total || 0)).toLocaleString()} DA</span>
                </div>

                <div className="flex justify-between items-center pt-2 border-t border-dashed border-slate-300 font-bold text-xs">
                  <span>Estimated Benefit</span>
                  <span className={calculateOrderProfit(selectedOrder, inventoryItems, products, defaultEurRate) >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                    {calculateOrderProfit(selectedOrder, inventoryItems, products, defaultEurRate) >= 0 ? '+' : ''}
                    {Math.round(calculateOrderProfit(selectedOrder, inventoryItems, products, defaultEurRate)).toLocaleString()} DA
                  </span>
                </div>
              </div>

              {/* Payments & Debt Tracking */}
              {onLogPayment && (
                <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-slate-900">Payments & Debt Tracking</h4>
                    {(() => {
                      const pm = getDerivedPaymentStatus(selectedOrder);
                      const pAmt = Number(selectedOrder.paid_amount) || 0;
                      const tAmt = Number(selectedOrder.total) || 0;
                      if (pm === 'paid') return <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-emerald-50 text-emerald-900 border border-emerald-200/80">Fully Paid</span>;
                      if (pm === 'partial') return <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-50 text-amber-900 border border-amber-200/80">Debt: {(tAmt - pAmt).toLocaleString()} DA</span>;
                      return <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-rose-50 text-rose-900 border border-rose-200/80">Unpaid</span>;
                    })()}
                  </div>

                  <div className="flex items-center justify-between text-xs p-3 bg-slate-50 rounded-lg">
                    <div className="text-center">
                      <div className="text-slate-500 font-semibold mb-0.5">Total</div>
                      <div className="font-black text-slate-900">{Number(selectedOrder.total || 0).toLocaleString()}</div>
                    </div>
                    <div className="text-center">
                      <div className="text-slate-500 font-semibold mb-0.5">Paid</div>
                      <div className="font-black text-emerald-600">{Number(selectedOrder.paid_amount || 0).toLocaleString()}</div>
                    </div>
                    <div className="text-center">
                      <div className="text-slate-500 font-semibold mb-0.5">Debt</div>
                      <div className="font-black text-rose-600">{(Number(selectedOrder.total || 0) - Number(selectedOrder.paid_amount || 0)).toLocaleString()}</div>
                    </div>
                  </div>

                  {/* Payment Timeline */}
                  {(() => {
                    let history: any[] = [];
                    if (typeof selectedOrder.payment_history === 'string') {
                      try { history = JSON.parse(selectedOrder.payment_history); } catch(e) {}
                    } else if (Array.isArray(selectedOrder.payment_history)) {
                      history = selectedOrder.payment_history;
                    }
                    if (history.length === 0) return null;
                    return (
                      <div className="space-y-1.5">
                        <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Payment History</div>
                        <div className="space-y-1">
                          {history.map((h, i) => (
                            <div key={i} className="flex justify-between items-center text-xs py-1 border-b border-slate-100 last:border-0">
                              <span className="text-slate-500">{new Date(h.date).toLocaleString('fr-DZ', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                              <span className="font-bold text-emerald-700">+{Number(h.amount).toLocaleString()} DA</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  {(selectedOrder.payment_status !== 'paid') && (
                    <div className="flex gap-2 pt-1">
                      <button
                        onClick={() => {
                          const amt = window.prompt("Enter amount paid today (DA):");
                          if (amt && !isNaN(Number(amt))) {
                            onLogPayment(selectedOrder.id, Number(amt), false);
                            setSelectedOrder({ ...selectedOrder, paid_amount: (Number(selectedOrder.paid_amount) || 0) + Number(amt), payment_status: 'partial' });
                          }
                        }}
                        className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg text-xs transition-colors"
                      >
                        Log Partial Payment
                      </button>
                      <button
                        onClick={() => {
                          if (window.confirm("Mark the remaining balance as fully paid today?")) {
                            onLogPayment(selectedOrder.id, 0, true);
                            setSelectedOrder({ ...selectedOrder, paid_amount: selectedOrder.total, payment_status: 'paid' });
                          }
                        }}
                        className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-xs transition-colors"
                      >
                        Mark Fully Paid
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Status Updater Buttons */}
              <div className="space-y-2">
                <label className="font-bold text-slate-700">Update Order Status</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(['waiting', 'confirmed', 'delivered', 'canceled'] as const).map(st => (
                    <button
                      key={st}
                      onClick={() => {
                        onUpdateStatus(selectedOrder.id, st);
                        setSelectedOrder({ ...selectedOrder, status: st });
                      }}
                      className={`py-2 rounded-xl font-bold capitalize text-xs transition-all ${
                        selectedOrder.status === st
                          ? 'bg-slate-900 text-white shadow-sm'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {/* Current carrier / tracking summary */}
              {(() => {
                const carrierInfo = getOrderCarrierInfo(selectedOrder);
                if (!carrierInfo) return null;
                return (
                  <div className="flex items-center gap-2 flex-wrap bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-600">
                    <Truck className="w-3.5 h-3.5 text-slate-500" />
                    <span>
                      Dispatched via <strong className="text-slate-900">{carrierInfo.label}</strong> — Tracking:{' '}
                      <span className="font-mono text-slate-900 select-all">{carrierInfo.trackingId}</span>
                    </span>
                  </div>
                );
              })()}

              {/* Bottom Action Bar: Print Invoice, 3 Ecotrack Carriers & Delete Order */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-3 border-t border-slate-100">
                <button
                  onClick={() => handlePrintInvoice(selectedOrder)}
                  className="sm:col-span-2 py-3 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl flex items-center justify-center gap-2 text-xs transition-colors shadow-sm min-h-[44px]"
                >
                  <Printer className="w-4 h-4 text-red-500 shrink-0" />
                  <span>Print Customer Invoice / Receipt</span>
                </button>

                {DELIVERY_CARRIERS.map((c) => {
                  const isSendingThis = submittingCarrier === c.slug;
                  return (
                    <button
                      key={c.slug}
                      onClick={() => handleEcotrackSubmit(selectedOrder, c.slug)}
                      disabled={!!submittingCarrier}
                      className={`py-3 ${c.buttonClass} disabled:opacity-50 text-white font-bold rounded-xl flex items-center justify-center gap-2 text-xs transition-colors shadow-sm min-h-[44px]`}
                    >
                      {isSendingThis ? (
                        <Clock className="w-4 h-4 animate-spin shrink-0" />
                      ) : (
                        <Truck className="w-4 h-4 shrink-0" />
                      )}
                      <span>{isSendingThis ? 'Sending...' : `📦 Add to ${c.label}`}</span>
                    </button>
                  );
                })}

                <button
                  onClick={() => {
                    if (confirm(`Are you sure you want to delete order #${selectedOrder.id}?`)) {
                      onDeleteOrder(selectedOrder.id);
                      setSelectedOrder(null);
                      cancelEditingItems();
                    }
                  }}
                  className="sm:col-span-2 py-3 px-4 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-xl flex items-center justify-center gap-1.5 text-xs transition-colors border border-rose-200 min-h-[44px]"
                >
                  <Trash2 className="w-4 h-4 shrink-0" />
                  <span>Delete Order</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
