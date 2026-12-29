import React, { useState, useMemo, useRef, useEffect } from 'react';
import { PreOrder, InventoryItem, Product, Customer } from '../types';
import { calculatePreorderProfit, getProductPricingAndCost, getPreorderCurrentTotal, getPreorderLineUnitPrice } from '../lib/calculations';
import { PhoneContactAction } from '../components/PhoneContactAction';
import { WhatsAppTemplates } from '../lib/whatsapp';
import { 
  Clock, 
  Search, 
  Eye, 
  CheckCircle, 
  XCircle, 
  Trash2, 
  X, 
  Printer, 
  FileText, 
  PackageCheck,
  Plus,
  Check,
  RotateCcw,
  User
} from 'lucide-react';

function parseField(val: any): any[] {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  if (typeof val === 'object') return [val];
  try {
    return JSON.parse(val);
  } catch (_) {
    return [];
  }
}

/** Ordered units on a pre-order line (always >= 1). */
function lineQty(it: any): number {
  return Math.max(1, Number(it?.qty) || 1);
}

/** Units already handed over on a pre-order line, clamped to the ordered qty. */
function lineFulfilledQty(it: any): number {
  return Math.min(lineQty(it), Math.max(0, Number(it?.fulfilled_qty ?? it?.fulfilledQty) || 0));
}

/** DZD already credited to the budget for a pre-order line. */
function lineFulfilledValue(it: any): number {
  const explicit = Number(it?.fulfilled_value ?? it?.fulfilledValue);
  if (Number.isFinite(explicit) && explicit > 0) return explicit;
  const qty = lineFulfilledQty(it);
  if (qty <= 0) return 0;
  return qty * (Number(it?.unit_price || it?.price) || 0);
}

interface FulfillItemResult {
  ok: boolean;
  item?: any;
  collected?: number;
  autoFulfilled?: boolean;
}

interface PreorderItemSearchInputProps {
  value: string;
  onSelect: (item: { productId: string; name: string; variant: string; price: number }) => void;
  onChangeText: (val: string) => void;
  products: Product[];
  inventoryItems: InventoryItem[];
  typeFilter?: 'supplement' | 'snack' | 'wholesale';
}

const PreorderItemSearchInput: React.FC<PreorderItemSearchInputProps> = ({
  value,
  onSelect,
  onChangeText,
  products = [],
  inventoryItems = [],
  typeFilter
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const candidates = useMemo(() => {
    const list: { id: string; name: string; variant: string; price: number; image?: string; stock?: number; sku?: string }[] = [];
    const seenKeys = new Set<string>();

    inventoryItems.forEach(inv => {
      if (typeFilter && (inv.type || 'supplement') !== typeFilter) return;
      const vSpec = inv.variant_spec || inv.size || '';
      const fullName = `${inv.brand ? inv.brand + ' - ' : ''}${inv.name}`;
      const key = `${inv.sku || inv.id}-${fullName}-${vSpec}`.toLowerCase();
      if (!seenKeys.has(key)) {
        seenKeys.add(key);

        // Find linked image from products if available
        let img = '';
        const matchingProd = products.find(p => (p.sku && p.sku === inv.sku) || p.name.toLowerCase() === inv.name.toLowerCase());
        if (matchingProd) {
          if (Array.isArray(matchingProd.imageUrl)) img = matchingProd.imageUrl[0] || '';
          else if (typeof matchingProd.imageUrl === 'string') img = matchingProd.imageUrl;
        }

        list.push({
          id: inv.sku || inv.id,
          name: fullName,
          variant: vSpec,
          price: Number(inv.retail_dzd) || 0,
          stock: Number(inv.stock || 0),
          sku: inv.sku || inv.id,
          image: img
        });
      }
    });

    return list;
  }, [inventoryItems, products, typeFilter]);

  const filteredCandidates = useMemo(() => {
    if (!value.trim()) return candidates.slice(0, 8);
    const q = value.toLowerCase().trim();
    return candidates.filter(c => 
      c.name.toLowerCase().includes(q) || 
      c.variant.toLowerCase().includes(q) ||
      (c.sku && c.sku.toLowerCase().includes(q))
    ).slice(0, 10);
  }, [candidates, value]);

  return (
    <div ref={wrapperRef} className="relative w-full">
      <div className="relative flex items-center">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 pointer-events-none" />
        <input
          type="text"
          placeholder="Search SKU or Product Name..."
          value={value}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            onChangeText(e.target.value);
            setIsOpen(true);
          }}
          className="w-full bg-white border border-slate-200 focus:border-red-500 focus:ring-2 focus:ring-red-100 rounded-lg pl-8 pr-7 py-1.5 font-bold text-xs text-slate-800 transition-all outline-none"
        />
        {value && (
          <button
            type="button"
            onClick={() => {
              onChangeText('');
              setIsOpen(true);
            }}
            className="absolute right-2 text-slate-400 hover:text-slate-600 p-0.5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {isOpen && filteredCandidates.length > 0 && (
        <div className="absolute left-0 top-full mt-1 w-[min(20rem,calc(100vw-3rem))] sm:w-[380px] bg-white rounded-2xl shadow-2xl border border-slate-200 z-[100] max-h-72 overflow-y-auto thin-scrollbar divide-y divide-slate-100 animate-in fade-in zoom-in-95">
          {filteredCandidates.map((c, i) => (
            <div
              key={`${c.id}-${i}`}
              onClick={() => {
                onSelect({
                  productId: c.id,
                  name: c.name,
                  variant: c.variant,
                  price: c.price,
                });
                setIsOpen(false);
              }}
              className="p-3 hover:bg-red-50/70 cursor-pointer flex items-center justify-between gap-3 transition-colors group"
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                {c.image ? (
                  <img src={c.image} alt={c.name} className="w-10 h-10 object-cover rounded-lg border border-slate-100 shrink-0 shadow-2xs" />
                ) : (
                  <div className="w-10 h-10 bg-slate-100 rounded-lg flex items-center justify-center text-slate-500 text-xs shrink-0 font-black border border-slate-200">
                    {c.name.charAt(0)}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-xs text-slate-900 group-hover:text-red-700 leading-snug line-clamp-2">
                    {c.name}
                  </div>
                  <div className="text-[10px] text-slate-500 flex items-center gap-1.5 mt-1 flex-wrap">
                    {c.variant && <span className="bg-slate-100 border border-slate-200/60 px-1.5 py-0.5 rounded font-semibold text-slate-700">{c.variant}</span>}
                    {c.sku && !c.sku.startsWith('prod_') && <span className="text-slate-400 font-mono">SKU: {c.sku}</span>}
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0 flex flex-col items-end justify-center pl-2">
                <div className="font-black text-xs text-slate-900">{c.price.toLocaleString()} DA</div>
                {c.stock !== undefined && (
                  <span className={`text-[10px] font-bold mt-1 px-1.5 py-0.5 rounded-full ${c.stock > 0 ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/60' : 'bg-rose-50 text-rose-600 border border-rose-200/60'}`}>
                    {c.stock > 0 ? `${c.stock} in stock` : 'Out of stock'}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

interface PreorderItemRow {
  id?: string;
  product_id: string;
  product_name: string;
  variant: string;
  flavor: string;
  qty: number;
  unit_price: number;
  fulfilled_qty: number;
  fulfilled_value: number;
}

const emptyItemRow = (): PreorderItemRow => ({
  product_id: '',
  product_name: '',
  variant: '',
  flavor: '',
  qty: 1,
  unit_price: 0,
  fulfilled_qty: 0,
  fulfilled_value: 0
});

interface PreordersPageProps {
  preorders: PreOrder[];
  preorderItems: any[];
  inventoryItems: InventoryItem[];
  products: Product[];
  customers?: Customer[];
  onToggleStatus: (id: string, currentStatus: PreOrder['status']) => Promise<void>;
  onDeletePreorder: (id: string) => Promise<void>;
  onSavePreorder?: (preorderData: Partial<PreOrder>, items: PreorderItemRow[]) => Promise<void>;
  /** Fulfil `fulfillQty` units of one line at `soldPrice`; credits the DZD budget. */
  onFulfillItem?: (preorderId: string, item: PreorderItemRow, fulfillQty: number, soldPrice: number) => Promise<FulfillItemResult>;
  /** Undo a line's fulfillment and pull its collected amount back out of the budget. */
  onUnfulfillItem?: (preorderId: string, itemId: string) => Promise<boolean>;
  defaultEurRate: number;
}

export const PreordersPage: React.FC<PreordersPageProps> = ({
  preorders,
  preorderItems,
  inventoryItems,
  products,
  customers = [],
  onToggleStatus,
  onDeletePreorder,
  onSavePreorder,
  onFulfillItem,
  onUnfulfillItem,
  defaultEurRate
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPreorder, setSelectedPreorder] = useState<PreOrder | null>(null);
  const [openDropdownId, setOpenDropdownId] = useState<string | null>(null);

  // New / Edit Pre-order Modal State
  const [isAddEditModalOpen, setIsAddEditModalOpen] = useState(false);
  const [editingPreorderId, setEditingPreorderId] = useState<string | null>(null);
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custNotes, setCustNotes] = useState('');
  const [custStatus, setCustStatus] = useState<PreOrder['status']>('pending');
  const [custSearchQuery, setCustSearchQuery] = useState('');
  const [isCustDropdownOpen, setIsCustDropdownOpen] = useState(false);
  const [itemRows, setItemRows] = useState<PreorderItemRow[]>([emptyItemRow()]);
  const [itemTypeFilter, setItemTypeFilter] = useState<'supplement' | 'snack' | 'wholesale'>('supplement');
  const [fulfillQtys, setFulfillQtys] = useState<Record<number, number>>({});
  const [modalError, setModalError] = useState('');
  const [busyRowIdx, setBusyRowIdx] = useState<number | null>(null);

  const filteredPreorders = preorders.filter(p => {
    // Exclude fulfilled pre-orders so they disappear from Pre-Orders manager and exist under Orders manager
    if (p.status === 'fulfilled') return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return (p.customer_name || '').toLowerCase().includes(q) || (p.customer_phone || '').toLowerCase().includes(q) || (p.id || '').toLowerCase().includes(q);
  });

  // Open Modal for New Pre-Order
  const handleOpenAddModal = () => {
    setEditingPreorderId(null);
    setCustName('');
    setCustPhone('');
    setCustNotes('');
    setCustStatus('pending');
    setCustSearchQuery('');
    setIsCustDropdownOpen(false);
    setItemTypeFilter('supplement');
    setItemRows([emptyItemRow()]);
    setFulfillQtys({});
    setModalError('');
    setIsAddEditModalOpen(true);
  };

  // Open Modal for Edit Pre-Order
  const handleOpenEditModal = (p: PreOrder) => {
    setEditingPreorderId(p.id);
    setCustName(p.customer_name || '');
    setCustPhone(p.customer_phone || '');
    setCustNotes(p.notes || '');
    setCustStatus(p.status || 'pending');
    setCustSearchQuery(p.customer_name || '');
    setIsCustDropdownOpen(false);
    setItemTypeFilter('supplement');
    setFulfillQtys({});
    setModalError('');

    const existingItems = preorderItems.filter(x => x.pre_order_id === p.id);
    if (existingItems.length > 0) {
      setItemRows(existingItems.map(i => ({
        id: i.id,
        product_id: i.product_id || '',
        product_name: i.product_name || '',
        variant: i.variant || '',
        flavor: i.flavor || '',
        qty: lineQty(i),
        unit_price: Number(i.unit_price || i.price) || 0,
        fulfilled_qty: lineFulfilledQty(i),
        fulfilled_value: Math.round(lineFulfilledValue(i))
      })));
    } else {
      setItemRows([emptyItemRow()]);
    }
    setIsAddEditModalOpen(true);
  };

  // Save Pre-Order Modal
  const handleSavePreorderModal = async () => {
    if (!custName.trim()) {
      setModalError('Customer name is required.');
      return;
    }

    // Filter valid item rows
    const validRows = itemRows.filter(r => r.product_id || r.product_name.trim());
    const totalAmount = validRows.reduce((sum, r) => sum + (Number(r.unit_price) * (Number(r.qty) || 1)), 0);

    if (onSavePreorder) {
      await onSavePreorder(
        {
          id: editingPreorderId || undefined,
          customer_name: custName.trim(),
          customer_phone: custPhone.trim(),
          notes: custNotes.trim(),
          status: custStatus,
          total_amount: totalAmount
        },
        validRows
      );
    }

    setModalError('');
    setIsAddEditModalOpen(false);
  };

  // Fulfil part of a line straight from the edit modal (saved immediately + added to the DZD budget)
  const handleFulfillRow = async (idx: number) => {
    const row = itemRows[idx];
    if (!row) return;
    if (!editingPreorderId) {
      setModalError('Save the pre-order first, then you can fulfil its lines.');
      return;
    }
    if (!row.id) {
      setModalError('Add the product to the pre-order and save it before fulfilling this line.');
      return;
    }
    if (!onFulfillItem) return;

    const remaining = Math.max(0, (Number(row.qty) || 1) - (Number(row.fulfilled_qty) || 0));
    if (remaining <= 0) {
      setModalError('This line is already fully fulfilled.');
      return;
    }
    const wanted = Number(fulfillQtys[idx]) > 0 ? Number(fulfillQtys[idx]) : remaining;
    const qty = Math.min(remaining, Math.max(1, Math.floor(wanted)));
    const price = Number(row.unit_price) || 0;
    if (price <= 0) {
      setModalError('Enter the price you sold this line for first.');
      return;
    }

    setModalError('');
    setBusyRowIdx(idx);
    const res = await onFulfillItem(editingPreorderId, { ...row }, qty, price);
    setBusyRowIdx(null);

    if (res && res.ok && res.item) {
      setItemRows(prev => {
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          id: res.item.id || next[idx].id,
          unit_price: Number(res.item.unit_price ?? res.item.price ?? next[idx].unit_price) || 0,
          fulfilled_qty: Number(res.item.fulfilled_qty) || 0,
          fulfilled_value: Number(res.item.fulfilled_value) || 0
        };
        return next;
      });
      setFulfillQtys(prev => {
        const next = { ...prev };
        delete next[idx];
        return next;
      });
      if (res.autoFulfilled) setCustStatus('fulfilled');
    }
  };

  // Undo a line fulfillment and pull its money back out of the budget
  const handleUndoRow = async (idx: number) => {
    const row = itemRows[idx];
    if (!row?.id || !editingPreorderId || !onUnfulfillItem) return;
    const collected = Number(row.fulfilled_value) || 0;
    if (!confirm(`Undo the fulfillment of "${row.product_name || 'this line'}"?\n${collected.toLocaleString()} DA will be removed from the DZD budget.`)) return;

    setModalError('');
    setBusyRowIdx(idx);
    const ok = await onUnfulfillItem(editingPreorderId, row.id);
    setBusyRowIdx(null);
    if (ok) {
      setItemRows(prev => {
        const next = [...prev];
        next[idx] = { ...next[idx], fulfilled_qty: 0, fulfilled_value: 0 };
        return next;
      });
      setCustStatus('pending');
    }
  };

  // Resolve inventory item selection in modal row
  const handleSelectInventoryItem = (index: number, skuOrName: string) => {
    const q = skuOrName.trim().toLowerCase();
    const inv = inventoryItems.find(x => (x.id || '').toLowerCase() === q || (x.name || '').toLowerCase() === q);
    
    const prod = products.find(x => {
      if ((x.name || '').toLowerCase() === q || (x.id || '').toLowerCase() === q) return true;
      if (x.variants) {
        return x.variants.some((v: any) => {
          if (v.sku && String(v.sku).toLowerCase() === q) return true;
          if (v.flavorSkus) {
            return Object.values(v.flavorSkus).some((s: any) => String(s).toLowerCase() === q);
          }
          return false;
        });
      }
      return false;
    });

    const nextRows = [...itemRows];
    if (inv) {
      nextRows[index] = {
        ...nextRows[index],
        product_id: inv.id,
        product_name: `${inv.brand ? inv.brand + ' - ' : ''}${inv.name}`,
        variant: inv.variant_spec || inv.size || '',
        unit_price: inv.retail_dzd || 0
      };
    } else if (prod) {
      let v = prod.variants?.[0];
      let variantLabel = '';
      if (prod.variants) {
        const foundV = prod.variants.find((v: any) => {
          if (v.sku && String(v.sku).toLowerCase() === q) return true;
          if (v.flavorSkus) {
            return Object.values(v.flavorSkus).some((s: any) => String(s).toLowerCase() === q);
          }
          return false;
        });
        if (foundV) {
          v = foundV;
          variantLabel = v.weight ? `${v.weight}${v.unit || ''}` : (v.label || v.name || v.sku || '');
        }
      }
      nextRows[index] = {
        ...nextRows[index],
        product_id: prod.id,
        product_name: prod.name,
        variant: variantLabel || (nextRows[index].variant || ''),
        unit_price: v?.price || prod.variants?.[0]?.price || Number((prod as any).price) || 0
      };
    } else {
      nextRows[index] = {
        ...nextRows[index],
        product_name: skuOrName
      };
    }
    setItemRows(nextRows);
  };

  // Print Customer Invoice
  const handlePrintCustomerInvoice = (p: PreOrder) => {
    const items = preorderItems.filter(x => x.pre_order_id === p.id);

    const rowsHtml = items.map((item, idx) => {
      const price = getPreorderLineUnitPrice(item, inventoryItems);
      const itemTotal = price * Math.max(1, Number(item.qty) || 1);

      return `
        <tr>
          <td>${idx + 1}</td>
          <td>
            <div style="font-weight: 600; color: #0f172a;">${item.product_name || 'Supplement'}</div>
            <div style="font-size: 11.5px; color: #64748b; margin-top: 2px;">${[item.variant, item.flavor].filter(Boolean).join(" | ")}</div>
          </td>
          <td style="text-align: center; font-weight: 600;">${item.qty}</td>
          <td style="text-align: right;">${price.toLocaleString()} DA</td>
          <td style="text-align: right; font-weight: 600; color: #0f172a;">${itemTotal.toLocaleString()} DA</td>
        </tr>
      `;
    }).join("");

    const grandTotal = getPreorderCurrentTotal(p, preorderItems, inventoryItems);

    const printWin = window.open('', '_blank', 'width=800,height=700');
    if (!printWin) return;

    printWin.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Invoice - ${p.customer_name}</title>
        <style>
          @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700;800&display=swap');
          body { font-family: 'Outfit', sans-serif; color: #1e293b; padding: 40px; margin: 0; line-height: 1.5; background: #fff; }
          .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #f1f5f9; padding-bottom: 24px; margin-bottom: 30px; }
          .logo { font-size: 26px; font-weight: 800; color: #ad0000; letter-spacing: -0.5px; }
          .logo span { color: #0f172a; font-weight: 400; }
          .title { font-size: 18px; font-weight: 700; text-align: right; text-transform: uppercase; color: #64748b; letter-spacing: 1px; }
          .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 30px; }
          .info-block h3 { margin: 0 0 6px 0; font-size: 11px; text-transform: uppercase; color: #94a3b8; font-weight: 700; letter-spacing: 1px; }
          .info-block p { margin: 0; font-size: 14px; font-weight: 500; color: #334155; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 30px; }
          th { background: #f8fafc; border-bottom: 2px solid #e2e8f0; padding: 12px 10px; font-size: 11px; font-weight: 700; text-transform: uppercase; color: #64748b; text-align: left; letter-spacing: 0.5px; }
          td { border-bottom: 1px solid #f1f5f9; padding: 14px 10px; font-size: 13.5px; color: #334155; }
          .summary-table { width: 340px; margin-left: auto; margin-top: 20px; }
          .summary-table tr.total { font-size: 18px; font-weight: 700; color: #ad0000; border-top: 2px solid #f1f5f9; }
          .summary-table tr.total td { color: #ad0000; padding-top: 16px; }
          .footer { text-align: center; margin-top: 80px; font-size: 12px; color: #94a3b8; border-top: 1px solid #f1f5f9; padding-top: 20px; font-weight: 500; }
          .btn-print { padding: 10px 20px; background: #ad0000; color: white; border: none; border-radius: 6px; font-weight: bold; cursor: pointer; font-size: 13px; font-family: 'Outfit', sans-serif; transition: background 0.2s; }
          .btn-print:hover { background: #880000; }
          @media print { .no-print { display: none !important; } }
        </style>
      </head>
      <body>
        <div class="no-print" style="margin-bottom: 30px; text-align: right;">
          <button class="btn-print" onclick="window.print()">Print / Save PDF</button>
        </div>
        <div class="header">
          <div>
            <div class="logo">ByBens <span>Supplements</span></div>
            <div style="font-size:12px; color:#475569; margin-top:4px; font-weight:500; line-height:1.4;">
              ?? +213 662 269 449 &nbsp;|&nbsp; ?? contact@bybens.com<br>
              ?? Instagram: @BENS.SUPPLEMENTS &nbsp;|&nbsp; ?? www.bybens.com
            </div>
          </div>
          <div class="title">Customer Invoice<br><span style="font-size:11.5px;font-weight:500;text-transform:none;color:#94a3b8;">Pre-order ID: ${p.id}</span></div>
        </div>
        <div class="info-grid">
          <div class="info-block">
            <h3>Billed To</h3>
            <p style="font-size: 17px; font-weight: 700; color:#0f172a; margin-bottom:4px;">${p.customer_name}</p>
            <p style="font-weight: 500; color: #475569;">?? ${p.customer_phone}</p>
          </div>
          <div class="info-block" style="text-align: right;">
            <h3>Invoice Date</h3>
            <p style="font-size: 15px; font-weight: 600; color: #0f172a;">${new Date(p.date || p.created_at || '').toLocaleDateString(undefined, { dateStyle: 'long' })}</p>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th style="width: 40px;">#</th>
              <th>Product Details</th>
              <th style="width: 80px; text-align: center;">Qty</th>
              <th style="width: 130px; text-align: right;">Unit Price</th>
              <th style="width: 130px; text-align: right;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || '<tr><td colSpan="5" style="text-align:center;">No items recorded</td></tr>'}
          </tbody>
        </table>
        <table class="summary-table">
          <tr class="total">
            <td>Grand Total (DZD):</td>
            <td style="text-align: right;">${grandTotal.toLocaleString()} DA</td>
          </tr>
        </table>
        <div class="footer">
          Thank you for shopping with ByBens!<br>
          <span style="font-weight:600; color:#475569;">?? +213 662 269 449 &nbsp;�&nbsp; ?? contact@bybens.com &nbsp;�&nbsp; ?? @BENS.SUPPLEMENTS &nbsp;�&nbsp; ?? www.bybens.com</span>
        </div>
      </body>
      </html>
    `);
    printWin.document.close();
  };

  // Print Legacy Courier Slip
  const handlePrintCourierSlip = (p: PreOrder) => {
    const items = preorderItems.filter(x => x.pre_order_id === p.id);
    let totalDeliveryFee = 0;

    const rowsHtml = items.map((item, idx) => {
      const invItem = inventoryItems.find(x => x.id === item.product_id);
      const deliveryUnit = invItem ? (Number(invItem.delivery_dzd) || 0) : 0;
      const deliveryItemTotal = deliveryUnit * (Number(item.qty) || 1);
      totalDeliveryFee += deliveryItemTotal;

      return `
        <tr>
          <td>${idx + 1}</td>
          <td>
            <div style="font-weight: 600; color: #0f172a;">${item.product_name || 'Supplement'}</div>
            <div style="font-size: 11.5px; color: #64748b; margin-top: 2px;">${[item.variant, item.flavor].filter(Boolean).join(" | ")}</div>
          </td>
          <td style="text-align: center; font-weight: 700; color: #0f172a;">${item.qty}</td>
          <td style="text-align: right;">${deliveryUnit.toLocaleString()} DA</td>
          <td style="text-align: right; font-weight: 600; color: #0f172a;">${deliveryItemTotal.toLocaleString()} DA</td>
        </tr>
      `;
    }).join("");

    const deliveryFeeToCollect = totalDeliveryFee > 0 ? totalDeliveryFee : getPreorderCurrentTotal(p, preorderItems, inventoryItems);

    const printWin = window.open('', '_blank', 'width=800,height=700');
    if (!printWin) return;

    printWin.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Delivery Slip - ${p.customer_name}</title>
        <style>
          @import url('https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700;800&display=swap');
          body { font-family: 'Outfit', sans-serif; color: #1e293b; padding: 40px; margin: 0; line-height: 1.5; background: #fff; }
          .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #f1f5f9; padding-bottom: 24px; margin-bottom: 30px; }
          .logo { font-size: 26px; font-weight: 800; color: #ad0000; letter-spacing: -0.5px; }
          .logo span { color: #0f172a; font-weight: 400; }
          .title { font-size: 18px; font-weight: 700; text-align: right; text-transform: uppercase; color: #64748b; letter-spacing: 1px; }
          .info-grid { display: grid; grid-template-columns: 1fr; gap: 15px; margin-bottom: 30px; }
          .info-block h3 { margin: 0 0 6px 0; font-size: 11px; text-transform: uppercase; color: #94a3b8; letter-spacing: 1px; font-weight: 700; }
          .info-block p { margin: 0; font-size: 14px; font-weight: 500; color: #334155; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 30px; }
          th { background: #f8fafc; border-bottom: 2px solid #e2e8f0; padding: 12px 10px; font-size: 11px; font-weight: 700; text-transform: uppercase; color: #64748b; text-align: left; letter-spacing: 0.5px; }
          td { border-bottom: 1px solid #f1f5f9; padding: 14px 10px; font-size: 13.5px; color: #334155; }
          .collect-box { padding: 22px; background: #fffbeb; border: 2px dashed #f59e0b; border-radius: 8px; font-size: 18px; font-weight: 800; color: #b45309; display: flex; justify-content: space-between; align-items: center; margin-top: 30px; }
          .collect-box span.val { font-size: 24px; color: #ad0000; font-weight: 800; }
          .footer { margin-top: 80px; display: flex; justify-content: space-between; font-size: 13px; color: #64748b; }
          .btn-print { padding: 10px 20px; background: #ad0000; color: white; border: none; border-radius: 6px; font-weight: bold; cursor: pointer; font-size: 13px; font-family: 'Outfit', sans-serif; transition: background 0.2s; }
          .btn-print:hover { background: #880000; }
          @media print { .no-print { display: none !important; } }
        </style>
      </head>
      <body>
        <div class="no-print" style="margin-bottom: 30px; text-align: right;">
          <button class="btn-print" onclick="window.print()">Print / Save PDF</button>
        </div>
        <div class="header">
          <div>
            <div class="logo">ByBens <span>Supplements</span></div>
            <div style="font-size:12px; color:#475569; margin-top:4px; font-weight:500; line-height:1.4;">
              ?? +213 662 269 449 &nbsp;|&nbsp; ?? contact@bybens.com<br>
              ?? Instagram: @BENS.SUPPLEMENTS &nbsp;|&nbsp; ?? www.bybens.com
            </div>
          </div>
          <div class="title">Courier Delivery Slip<br><span style="font-size:11.5px;font-weight:500;text-transform:none;color:#94a3b8;">Pre-order ID: ${p.id}</span></div>
        </div>
        <div class="info-grid">
          ${p.notes ? `
          <div class="info-block" style="background:#f8fafc; padding: 16px; border-radius: 8px; border:1px solid #e2e8f0;">
            <h3>Delivery Notes / Instructions</h3>
            <p style="font-size: 13.5px; font-weight: normal; color: #475569; white-space: pre-wrap; margin: 0;">${p.notes}</p>
          </div>` : ''}
        </div>
        <table>
          <thead>
            <tr>
              <th style="width: 40px;">#</th>
              <th>Product Details</th>
              <th style="width: 80px; text-align: center;">Qty</th>
              <th style="width: 130px; text-align: right;">Delivery Price</th>
              <th style="width: 130px; text-align: right;">Total</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || '<tr><td colSpan="5" style="text-align:center;">No items recorded</td></tr>'}
          </tbody>
        </table>

        <div class="collect-box">
          <span>COURIER: COLLECT DELIVERY FEE</span>
          <span class="val">${deliveryFeeToCollect.toLocaleString()} DA</span>
        </div>
        <div class="footer" style="margin-top: 40px; text-align: center; font-size: 12px; color: #64748b; border-top: 1px solid #f1f5f9; padding-top: 15px; font-weight: 500;">
          ByBens Supplements &nbsp;�&nbsp; ?? +213 662 269 449 &nbsp;�&nbsp; ?? contact@bybens.com &nbsp;�&nbsp; ?? @BENS.SUPPLEMENTS &nbsp;�&nbsp; ?? www.bybens.com
        </div>
      </body>
      </html>
    `);
    printWin.document.close();
  };

  // Fulfillment progress for a pre-order (ordered vs handed over vs collected money)
  const getFulfillmentSummary = (p: PreOrder) => {
    const items = preorderItems.filter(x => x.pre_order_id === p.id);
    const ordered = items.reduce((s, i) => s + lineQty(i), 0);
    const fulfilled = items.reduce((s, i) => s + lineFulfilledQty(i), 0);
    const collected = Math.round(items.reduce((s, i) => s + lineFulfilledValue(i), 0));
    return {
      items,
      ordered,
      fulfilled,
      collected,
      isPartial: fulfilled > 0 && fulfilled < ordered
    };
  };

  const modalCollected = itemRows.reduce((s, r) => s + (Number(r.fulfilled_value) || 0), 0);
  const modalRemainingValue = itemRows.reduce((s, r) => {
    const remainingQty = Math.max(0, (Number(r.qty) || 1) - (Number(r.fulfilled_qty) || 0));
    return s + remainingQty * (Number(r.unit_price) || 0);
  }, 0);
  const modalTotalValue = itemRows.reduce((s, r) => s + (Number(r.unit_price) || 0) * (Number(r.qty) || 1), 0);

  return (
    <div className="space-y-6">
      {/* Datalist for inventory SKU / Product Autocomplete in Modal */}
      <datalist id="preorder-inventory-skus-list">
        {inventoryItems.map(item => (
          <option key={item.id} value={item.id}>{item.brand ? item.brand + ' - ' : ''}{item.name} ({item.variant_spec || item.size || 'Default'})</option>
        ))}
      </datalist>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Pre-Orders Manager</h1>
          <p className="text-xs text-slate-500 mt-0.5">Manage customer pre-orders, create new orders, and print customer invoices & courier slips.</p>
        </div>

        <button
          onClick={handleOpenAddModal}
          className="flex items-center gap-1.5 bg-red-700 hover:bg-red-800 text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-sm transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>New Pre-Order</span>
        </button>
      </div>

      {/* Filter */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm flex items-center justify-between">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search Pre-Order ID, customer name, or phone..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-600/20"
          />
        </div>
      </div>

      {/* Preorders Mobile Cards (shown on screens < md) */}
      <div className="md:hidden space-y-3 mt-3">
        {filteredPreorders.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 text-center">
            <div className="flex flex-col items-center gap-2">
              <PackageCheck className="w-7 h-7 text-slate-300" />
              <p className="font-bold text-slate-500 text-xs">No pre-orders found.</p>
              <p className="text-[11px] text-slate-400">Pre-orders will appear here.</p>
            </div>
          </div>
        ) : (
          filteredPreorders.map(p => {
            const pItems = preorderItems.filter(x => x.pre_order_id === p.id);
            const profit = calculatePreorderProfit(p, preorderItems, inventoryItems, products, defaultEurRate);
            const itemsSummary = pItems.map(it => `${it.name || it.product_name}${it.flavor ? ' (' + it.flavor + ')' : ''} x${it.qty}`).join(', ');
            const isDropdownOpen = openDropdownId === p.id;
            const summary = getFulfillmentSummary(p);
            const partial = p.status !== 'fulfilled' && summary.isPartial;
            return (
              <div key={p.id} className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
                {/* Header: Date + Total */}
                <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-black text-slate-900 text-sm truncate">{p.customer_name}</div>
                    <div className="text-[10px] font-bold text-slate-400 uppercase">
                      {new Date(p.date || p.created_at || '').toLocaleString('fr-DZ', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-black text-slate-900 text-sm">{getPreorderCurrentTotal(p, preorderItems, inventoryItems).toLocaleString()} <span className="text-[10px] font-bold">DA</span></div>
                    <div className={`text-[10px] font-black ${profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {profit >= 0 ? '+' : ''}{Math.round(profit).toLocaleString()} DA
                    </div>
                  </div>
                </div>

                {/* Items Summary */}
                <div className="px-4 py-2.5 space-y-1.5 text-xs">
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Items ({pItems.length})</div>
                    <div className="text-[11px] text-slate-700 line-clamp-2 break-words">{itemsSummary || '�'}</div>
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200/70 rounded-lg px-2 py-1.5">
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Fulfilled</span>
                    <span className="text-[11px] font-black text-slate-800">
                      {summary.ordered > 0 ? `${summary.fulfilled}/${summary.ordered}` : '�'}
                      {summary.collected > 0 && <span className="ml-1.5 text-emerald-700">{summary.collected.toLocaleString()} DA</span>}
                    </span>
                  </div>
                  <PhoneContactAction
                    phone={p.customer_phone}
                    customerName={p.customer_name}
                    message={WhatsAppTemplates.preorderUpdate(p.customer_name, p.id, `${pItems.length} item(s)`)}
                    className="mt-0.5"
                  />
                </div>

                {/* Status + Actions */}
                <div className="px-4 py-3 bg-slate-50/50 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold capitalize ${
                    p.status === 'fulfilled' ? 'bg-emerald-100 text-emerald-800' :
                    partial ? 'bg-sky-100 text-sky-800' :
                    p.status === 'pending' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'
                  }`}>
                    {partial ? 'partial' : p.status}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button onClick={() => setSelectedPreorder(p)} className="p-1.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg" title="View Items">
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button onClick={() => handleOpenEditModal(p)} className="px-2 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-bold text-xs">Edit</button>
                    <div className="relative">
                      <button onClick={() => setOpenDropdownId(isDropdownOpen ? null : p.id)} className="p-1.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-lg" title="Download & Print Invoices / Slips">
                        <Printer className="w-3.5 h-3.5" />
                      </button>
                      {isDropdownOpen && (
                        <div className="absolute right-0 top-full mt-1 w-40 bg-white border border-slate-200 rounded-xl shadow-xl z-50 p-1 text-left text-xs font-bold animate-in fade-in zoom-in-95">
                          <button onClick={() => { handlePrintCustomerInvoice(p); setOpenDropdownId(null); }} className="w-full text-left px-2.5 py-1.5 text-slate-700 hover:bg-slate-100 rounded-lg">??? Print Invoice</button>
                          <button onClick={() => { handlePrintCourierSlip(p); setOpenDropdownId(null); }} className="w-full text-left px-2.5 py-1.5 text-slate-700 hover:bg-slate-100 rounded-lg">?? Print Slip</button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Preorders Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="overflow-x-auto thin-scrollbar border border-slate-200/80 rounded-2xl bg-white shadow-xs">
          <table className="w-full text-xs text-left text-slate-700 min-w-[700px]">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="p-3">Date</th>
                <th className="p-3">Customer Name</th>
                <th className="p-3">Phone</th>
                <th className="p-3 text-center">Items Count</th>
                <th className="p-3">Fulfillment</th>
                <th className="p-3">Total Amount</th>
                <th className="p-3">Est. Benefit</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPreorders.map(p => {
                const pItems = preorderItems.filter(x => x.pre_order_id === p.id);
                const profit = calculatePreorderProfit(p, preorderItems, inventoryItems, products, defaultEurRate);
                const isDropdownOpen = openDropdownId === p.id;
                const summary = getFulfillmentSummary(p);
                const partial = p.status !== 'fulfilled' && summary.isPartial;

                return (
                  <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3 text-slate-500">{new Date(p.date || p.created_at || '').toLocaleDateString()}</td>
                    <td className="p-3 font-bold text-slate-900">{p.customer_name}</td>
                    <td className="p-3">
                      <PhoneContactAction
                        phone={p.customer_phone}
                        customerName={p.customer_name}
                        message={WhatsAppTemplates.preorderUpdate(p.customer_name, p.id, `${pItems.length} item(s)`)}
                      />
                    </td>
                    <td className="p-3 text-center font-bold">{pItems.length} item(s)</td>
                    <td className="p-3">
                      {summary.ordered > 0 ? (
                        <div className="min-w-[92px]">
                          <div className="flex items-center justify-between text-[11px] font-bold text-slate-700">
                            <span>{summary.fulfilled}/{summary.ordered}</span>
                            {summary.collected > 0 && <span className="text-emerald-700">{summary.collected.toLocaleString()} DA</span>}
                          </div>
                          <div className="mt-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${summary.fulfilled >= summary.ordered ? 'bg-emerald-500' : 'bg-sky-500'}`}
                              style={{ width: `${Math.min(100, Math.round((summary.fulfilled / summary.ordered) * 100))}%` }}
                            />
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-300">�</span>
                      )}
                    </td>
                    <td className="p-3 font-bold text-slate-900">{getPreorderCurrentTotal(p, preorderItems, inventoryItems).toLocaleString()} DA</td>
                    <td className={`p-3 font-bold ${profit >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {profit >= 0 ? '+' : ''}{Math.round(profit).toLocaleString()} DA
                    </td>
                    <td className="p-3">
                      <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold capitalize ${
                        p.status === 'fulfilled' ? 'bg-emerald-100 text-emerald-800' :
                        partial ? 'bg-sky-100 text-sky-800' :
                        p.status === 'pending' ? 'bg-amber-100 text-amber-800' : 'bg-rose-100 text-rose-800'
                      }`}>
                        {partial ? 'partial' : p.status}
                      </span>
                    </td>
                    <td className="p-3 text-center relative">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          onClick={() => setSelectedPreorder(p)}
                          className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg"
                          title="View Items"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => handleOpenEditModal(p)}
                          className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-bold text-xs"
                        >
                          Edit
                        </button>

                        {/* Download / Print Dropdown */}
                        <div className="relative">
                          <button
                            onClick={() => setOpenDropdownId(isDropdownOpen ? null : p.id)}
                            className="flex items-center gap-1 p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-bold text-xs"
                            title="Download & Print Invoices / Slips"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>

                          {isDropdownOpen && (
                            <div className="absolute right-0 bottom-full mb-1 w-44 bg-white border border-slate-200 rounded-xl shadow-xl z-50 p-1 text-left text-xs font-bold animate-in fade-in zoom-in-95">
                              <button
                                onClick={() => {
                                  setOpenDropdownId(null);
                                  handlePrintCustomerInvoice(p);
                                }}
                                className="w-full flex items-center gap-2 px-3 py-2 text-slate-700 hover:bg-slate-100 rounded-lg"
                              >
                                <FileText className="w-3.5 h-3.5 text-blue-600" />
                                <span>Customer Invoice</span>
                              </button>
                              <button
                                onClick={() => {
                                  setOpenDropdownId(null);
                                  handlePrintCourierSlip(p);
                                }}
                                className="w-full flex items-center gap-2 px-3 py-2 text-slate-700 hover:bg-slate-100 rounded-lg border-t border-slate-100"
                              >
                                <PackageCheck className="w-3.5 h-3.5 text-purple-600" />
                                <span>Courier Slip</span>
                              </button>
                            </div>
                          )}
                        </div>

                        <button
                          onClick={() => onToggleStatus(p.id, p.status)}
                          className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                            p.status === 'pending' ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {p.status === 'pending' ? (summary.isPartial ? 'Fulfill rest' : 'Fulfill') : 'Toggle Status'}
                        </button>
                        <button
                          onClick={() => {
                            if (confirm(`Delete pre-order for ${p.customer_name}?\nInventory stock reserved for this pre-order will NOT be restored.`)) onDeletePreorder(p.id);
                          }}
                          className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredPreorders.length === 0 && (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400">
                    No pre-orders recorded. Click "+ New Pre-Order" to create one.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* -- NEW / EDIT PRE-ORDER MODAL -- */}
      {isAddEditModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-4xl w-full max-h-[calc(100dvh-1rem)] sm:max-h-[85vh] overflow-hidden flex flex-col animate-in fade-in zoom-in-95">
            <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-base">
                {editingPreorderId ? `Edit Pre-Order � ${editingPreorderId}` : 'New Pre-Order'}
              </h3>
              <button onClick={() => setIsAddEditModalOpen(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              {/* Select Existing Customer (Public & Private) Real-time Autocomplete */}
              <div className="relative">
                <label className="font-bold text-slate-700 flex items-center justify-between mb-1">
                  <span>Select Existing Customer (Public & Private)</span>
                  <span className="text-[10px] text-slate-400 font-bold">?? All Clients ({customers.length})</span>
                </label>
                <div className="relative">
                  <User className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    placeholder="Type customer name or phone to search..."
                    value={custSearchQuery}
                    onFocus={() => setIsCustDropdownOpen(true)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustSearchQuery(val);
                      setCustName(val);
                      setIsCustDropdownOpen(true);
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-600/20"
                  />
                </div>

                {/* Real-time Floating Dropdown List */}
                {isCustDropdownOpen && custSearchQuery.trim().length > 0 && (
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-xl shadow-xl z-50 max-h-48 overflow-y-auto divide-y divide-slate-100 animate-in fade-in zoom-in-95">
                    {customers.filter(c => {
                      const q = custSearchQuery.toLowerCase().trim();
                      const fullName = `${c.name || ''} ${c.first_name || ''} ${c.last_name || ''}`.toLowerCase();
                      const phone = c.phone || '';
                      return fullName.includes(q) || phone.includes(q);
                    }).length === 0 ? (
                      <div className="p-3 text-center text-slate-400 text-[11px]">
                        No customer found for "{custSearchQuery}"
                      </div>
                    ) : (
                      customers.filter(c => {
                        const q = custSearchQuery.toLowerCase().trim();
                        const fullName = `${c.name || ''} ${c.first_name || ''} ${c.last_name || ''}`.toLowerCase();
                        const phone = c.phone || '';
                        return fullName.includes(q) || phone.includes(q);
                      }).map(c => {
                        const nameStr = c.name || `${c.first_name || ''} ${c.last_name || ''}`.trim() || 'Customer';
                        const groupStr = (c.group || c.group_type || 'public').toUpperCase();

                        return (
                          <div
                            key={c.id || c.phone}
                            onClick={() => {
                              setCustName(nameStr);
                              setCustPhone(c.phone || '');
                              setCustSearchQuery(nameStr);
                              setIsCustDropdownOpen(false);
                            }}
                            className="p-2.5 hover:bg-red-50/60 cursor-pointer transition-colors flex items-center justify-between text-xs"
                          >
                            <div>
                              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                                <span>{nameStr}</span>
                                <span className="text-[9px] font-extrabold bg-slate-100 text-slate-600 px-1.5 py-0.2 rounded border border-slate-200">
                                  {groupStr}
                                </span>
                              </div>
                              <div className="text-[10px] text-slate-500 font-medium">
                                {c.wilaya ? `${c.wilaya} - ${c.commune || ''}` : 'Registered Customer'}
                              </div>
                            </div>
                            <span className="font-bold text-red-700 text-[11px] bg-red-50 px-2 py-0.5 rounded-md border border-red-200">
                              ?? {c.phone || 'No phone'}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Customer Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Mohamed Karim"
                    value={custName}
                    onChange={(e) => setCustName(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Customer Phone *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 0550123456"
                    value={custPhone}
                    onChange={(e) => setCustPhone(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Notes / Instructions</label>
                <textarea
                  placeholder="Delivery timeline, batch notes..."
                  value={custNotes}
                  onChange={(e) => setCustNotes(e.target.value)}
                  rows={2}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5"
                />
              </div>

              {/* Items List Builder */}
              <div className="pt-2">
                <div className="flex items-center justify-between mb-2">
                  <div className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                    <span>Order Items List</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setItemRows([...itemRows, emptyItemRow()]);
                      setFulfillQtys({});
                    }}
                    className="text-xs font-bold text-red-700 hover:text-red-800 flex items-center gap-1"
                  >
                    + Add Item Row
                  </button>
                </div>
                <p className="text-[10px] text-slate-400 mt-1">
                  Stock is reserved when a pre-order is created. Removing a line or lowering its qty does not return stock to inventory; adding units reserves only the increase.
                </p>

                {/* Inventory Type Filter (matches Inventory tabs) */}
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <div className="flex p-1 bg-slate-100 rounded-xl gap-1">
                    {(['supplement', 'snack', 'wholesale'] as const).map(t => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setItemTypeFilter(t)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all ${
                          itemTypeFilter === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                        }`}
                      >
                        {t === 'supplement' ? '?? Supplements' : t === 'snack' ? '?? Snacks & Bars' : '?? Wholesale'}
                        ({inventoryItems.filter(i => (i.type || 'supplement') === t).length})
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  {itemRows.map((row, idx) => {
                    const orderedQty = Math.max(1, Number(row.qty) || 1);
                    const fulfilledQty = Math.min(orderedQty, Math.max(0, Number(row.fulfilled_qty) || 0));
                    const remainingQty = Math.max(0, orderedQty - fulfilledQty);
                    const soldPrice = Number(row.unit_price) || 0;
                    const lineCollected = Math.round(Number(row.fulfilled_value) || 0);
                    const canFulfill = !!editingPreorderId && !!row.id && remainingQty > 0;
                    const draftQty = fulfillQtys[idx] === undefined ? remainingQty : fulfillQtys[idx];
                    const busy = busyRowIdx === idx;

                    return (
                      <div key={row.id || idx} className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
                        <div className="grid grid-cols-12 gap-2 items-end">
                          <div className="col-span-9">
                            <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Product SKU / Name</label>
                            <PreorderItemSearchInput
                              value={row.product_name}
                              onChangeText={(text) => {
                                const next = [...itemRows];
                                next[idx].product_name = text;
                                setItemRows(next);
                              }}
                              onSelect={(sel) => {
                                const next = [...itemRows];
                                next[idx].product_id = sel.productId;
                                next[idx].product_name = sel.name;
                                if (sel.variant) next[idx].variant = sel.variant;
                                if (sel.price) next[idx].unit_price = sel.price;
                                setItemRows(next);
                              }}
                              products={products}
                              inventoryItems={inventoryItems}
                              typeFilter={itemTypeFilter}
                            />
                          </div>

                          <div className="col-span-3">
                            <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Variant Spec</label>
                            <input
                              type="text"
                              placeholder="2.27kg"
                              value={row.variant}
                              onChange={(e) => {
                                const next = [...itemRows];
                                next[idx].variant = e.target.value;
                                setItemRows(next);
                              }}
                              className="w-full bg-white border border-slate-200 rounded-lg p-1.5 text-xs"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-12 gap-2 items-end">
                          <div className="col-span-2">
                            <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Ordered</label>
                            <input
                              type="number"
                              min="1"
                              value={row.qty}
                              onChange={(e) => {
                                const next = [...itemRows];
                                const qty = Math.max(1, parseInt(e.target.value) || 1);
                                next[idx].qty = qty;
                                if ((Number(next[idx].fulfilled_qty) || 0) > qty) {
                                  next[idx].fulfilled_qty = qty;
                                }
                                setItemRows(next);
                              }}
                              className="w-full bg-white border border-slate-200 rounded-lg p-1.5 font-bold text-xs text-center"
                            />
                          </div>

                          <div className="col-span-3">
                            <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Sold Price (DA)</label>
                            <input
                              type="number"
                              min="0"
                              value={row.unit_price}
                              onChange={(e) => {
                                const next = [...itemRows];
                                next[idx].unit_price = Math.max(0, Number(e.target.value) || 0);
                                setItemRows(next);
                              }}
                              className="w-full bg-white border border-slate-200 rounded-lg p-1.5 font-bold text-xs text-right"
                              title="The price this line was actually sold at � used when fulfilling"
                            />
                          </div>

                          <div className="col-span-2">
                            <label className="text-[10px] font-bold text-slate-500 block mb-0.5">Fulfill Qty</label>
                            <input
                              type="number"
                              min="0"
                              max={remainingQty}
                              disabled={!canFulfill}
                              value={draftQty}
                              onChange={(e) => {
                                const val = Math.max(0, Math.min(remainingQty, parseInt(e.target.value) || 0));
                                setFulfillQtys(prev => ({ ...prev, [idx]: val }));
                              }}
                              className="w-full bg-white border border-slate-200 rounded-lg p-1.5 font-bold text-xs text-center disabled:bg-slate-100 disabled:text-slate-400"
                            />
                          </div>

                          <div className="col-span-4 flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleFulfillRow(idx)}
                              disabled={!canFulfill || busy}
                              title={row.id ? 'Fulfill these units and add the amount to the DZD budget' : 'Save the pre-order first'}
                              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                                canFulfill && !busy
                                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                  : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>{busy ? 'Working�' : 'Fulfill'}</span>
                            </button>
                            {fulfilledQty > 0 && (
                              <button
                                type="button"
                                onClick={() => handleUndoRow(idx)}
                                disabled={busy}
                                title="Undo this line's fulfillment and remove its amount from the DZD budget"
                                className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Undo</span>
                              </button>
                            )}
                          </div>

                          <div className="col-span-1 flex items-center justify-end">
                            {itemRows.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setItemRows(itemRows.filter((_, i) => i !== idx));
                                  setFulfillQtys({});
                                }}
                                className="text-rose-600 hover:text-rose-800 p-1 text-base leading-none"
                                title="Remove line"
                              >
                                �
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[10px] font-bold">
                          <span className={remainingQty === 0 ? 'text-emerald-700' : 'text-slate-500'}>
                            {fulfilledQty}/{orderedQty} fulfilled
                            {lineCollected > 0 && ` � ${lineCollected.toLocaleString()} DA collected`}
                            {remainingQty > 0 && ` � ${remainingQty} left`}
                          </span>
                          <span className="text-slate-700">Line: {(soldPrice * orderedQty).toLocaleString()} DA</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Status */}
              <div>
                <label className="font-bold text-slate-700 block mb-1">Status</label>
                <select
                  value={custStatus}
                  onChange={(e) => setCustStatus(e.target.value as PreOrder['status'])}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold"
                >
                  <option value="pending">Pending</option>
                  <option value="fulfilled">Fulfilled</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            </div>

            <div className="border-t border-slate-100 bg-slate-50/50">
              {modalError && (
                <div className="px-5 pt-3 text-[11px] font-bold text-rose-600">{modalError}</div>
              )}
              {editingPreorderId && (
                <div className="px-5 pt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-bold">
                  <span className="text-emerald-700">Collected: {modalCollected.toLocaleString()} DA</span>
                  <span className="text-slate-600">Remaining: {Math.round(modalRemainingValue).toLocaleString()} DA</span>
                  <span className="text-slate-900">Order total: {Math.round(modalTotalValue).toLocaleString()} DA</span>
                  <span className="text-[10px] font-semibold text-slate-400">
                    Fulfilling a line adds its amount to the DZD budget immediately.
                  </span>
                </div>
              )}
              <div className="p-5 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setIsAddEditModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSavePreorderModal}
                  className="px-6 py-2 bg-red-700 hover:bg-red-800 text-white font-bold text-xs rounded-xl shadow-sm flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>Save Pre-Order</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* -- PREORDER ITEMS MODAL -- */}
      {selectedPreorder && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-xl w-full max-h-[calc(100dvh-1rem)] sm:max-h-[90vh] overflow-hidden flex flex-col animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between p-5 border-b border-slate-100 shrink-0">
              <h3 className="font-bold text-slate-900 text-base">
                Pre-Order Items � {selectedPreorder.customer_name}
              </h3>
              <button onClick={() => setSelectedPreorder(null)} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto flex-1 min-h-0">
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs text-slate-600">
                Customer Phone: <strong className="text-slate-900">{selectedPreorder.customer_phone}</strong> | Total: <strong className="text-slate-900">{getPreorderCurrentTotal(selectedPreorder, preorderItems, inventoryItems).toLocaleString()} DA</strong>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 font-bold text-slate-600">
                    <tr>
                      <th className="p-2.5">Product</th>
                      <th className="p-2.5">Variant</th>
                      <th className="p-2.5 text-center">Qty</th>
                      <th className="p-2.5 text-center">Fulfilled</th>
                      <th className="p-2.5 text-right">Unit Price</th>
                      <th className="p-2.5 text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {preorderItems.filter(x => x.pre_order_id === selectedPreorder.id).map((itm, idx) => {
                      const qty = Number(itm.qty) || 1;
                      const fallbackPrice = Number(itm.unit_price || itm.price || itm.unitPrice) || 0;
                      const info = getProductPricingAndCost(itm.product_id || itm.product_name, itm.variant, itm.flavor, fallbackPrice, inventoryItems, products, defaultEurRate);
                      const price = getPreorderLineUnitPrice(itm, inventoryItems);
                      const lineTotal = price * qty;

                      return (
                        <tr key={idx}>
                          <td className="p-2.5 font-bold">{itm.product_name || info.productName || '�'}</td>
                          <td className="p-2.5">{itm.variant || '�'}</td>
                          <td className="p-2.5 text-center font-bold">{qty}</td>
                          <td className="p-2.5 text-center font-bold">
                            {lineFulfilledQty(itm) > 0 ? (
                              <span className={lineFulfilledQty(itm) >= qty ? 'text-emerald-700' : 'text-sky-700'}>
                                {lineFulfilledQty(itm)}/{qty}
                                {lineFulfilledValue(itm) > 0 && (
                                  <span className="ml-1 font-semibold text-emerald-700">{Math.round(lineFulfilledValue(itm)).toLocaleString()} DA</span>
                                )}
                              </span>
                            ) : (
                              <span className="text-slate-300">�</span>
                            )}
                          </td>
                          <td className="p-2.5 text-right">{price ? price.toLocaleString() + ' DA' : '�'}</td>
                          <td className="p-2.5 text-right font-bold">{lineTotal ? lineTotal.toLocaleString() + ' DA' : '�'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => handlePrintCustomerInvoice(selectedPreorder)}
                  className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white font-bold text-xs rounded-xl flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Print Customer Invoice</span>
                </button>
                <button
                  onClick={() => handlePrintCourierSlip(selectedPreorder)}
                  className="px-4 py-2 bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs rounded-xl flex items-center gap-1.5"
                >
                  <PackageCheck className="w-3.5 h-3.5" />
                  <span>Print Courier Slip</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
