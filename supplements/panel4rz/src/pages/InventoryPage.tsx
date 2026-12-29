import React, { useState, useEffect, useRef, useMemo } from 'react';
import type { InventoryItem } from '../types';
import { calculateLandedCost, calculateMargin, calculateMarginPct } from '../lib/calculations';
import { 
  Euro, 
  Upload, 
  Download, 
  Plus, 
  Edit3, 
  Trash2, 
  ArrowRightLeft, 
  Check, 
  X, 
  Search,
  FileSpreadsheet,
  RotateCcw,
  Copy,
  Sparkles,
  ListPlus,
  Layers,
  Filter,
  Archive
} from 'lucide-react';

interface InventoryPageProps {
  inventoryItems: InventoryItem[];
  onSaveItem: (item: InventoryItem) => Promise<void>;
  onSaveBulkItems: (items: InventoryItem[]) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
  onDeleteBulkItems?: (ids: string[]) => Promise<void>;
  defaultEurRate: number;
  showToast: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

interface CsvDiffItem {
  item: InventoryItem;
  status: 'NEW' | 'MODIFIED';
  changesText: string;
}

// Days until best-before date (local midnight math, avoids UTC off-by-one).
// Returns null when unknown/invalid.
export const getDaysUntilBestBefore = (dateStr?: string | null): number | null => {
  if (!dateStr) return null;
  const d = new Date(`${dateStr}T00:00:00`);
  if (isNaN(d.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - today.getTime()) / 86400000);
};

// 'expired' | 'critical' (<=30d) | 'warning' (<=90d) | 'ok' | 'none' (unknown)
export const getBestBeforeLevel = (dateStr?: string | null): 'expired' | 'critical' | 'warning' | 'ok' | 'none' => {
  const days = getDaysUntilBestBefore(dateStr);
  if (days === null) return 'none';
  if (days < 0) return 'expired';
  if (days <= 30) return 'critical';
  if (days <= 90) return 'warning';
  return 'ok';
};

export function getNextSequentialSkuId(baseSku: string, existingItems: InventoryItem[], offset: number = 0): string {
  const cleanBase = baseSku.trim() || 'SUP-1001';
  const match = cleanBase.match(/^(.*?)(\d+)$/);

  if (match) {
    const prefix = match[1];
    const numStr = match[2];
    let num = parseInt(numStr, 10) + offset;
    let candidate = `${prefix}${String(num).padStart(numStr.length, '0')}`;

    while (existingItems.some(i => i.id.toLowerCase() === candidate.toLowerCase())) {
      num += 1;
      candidate = `${prefix}${String(num).padStart(numStr.length, '0')}`;
    }
    return candidate;
  }

  return offset === 0 ? cleanBase : `${cleanBase}-${offset + 1}`;
}

export const InventoryPage: React.FC<InventoryPageProps> = ({
  inventoryItems,
  onSaveItem,
  onSaveBulkItems,
  onDeleteItem,
  onDeleteBulkItems,
  defaultEurRate,
  showToast
}) => {
  const [activeTab, setActiveTab] = useState<'supplement' | 'snack' | 'wholesale'>('supplement');
  const [showArchived, setShowArchived] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedBrand, setSelectedBrand] = useState<string>('all');
  const [isSpreadsheetMode, setIsSpreadsheetMode] = useState(false);
  const [pendingSpreadsheetEdits, setPendingSpreadsheetEdits] = useState<Record<string, InventoryItem>>({});
  const [sortField, setSortField] = useState<keyof InventoryItem | 'landed' | 'margin'>('id');
  const [sortAsc, setSortAsc] = useState(true);
  const [selectedSkuIds, setSelectedSkuIds] = useState<string[]>([]);

  // Bulk Restock Modal State
  const [isBulkRestockOpen, setIsBulkRestockOpen] = useState(false);
  const [bulkRestockTarget, setBulkRestockTarget] = useState<'dz' | 'eu'>('dz');
  const [bulkRestockQtys, setBulkRestockQtys] = useState<Record<string, number>>({});
  const [bulkRestockBestBefore, setBulkRestockBestBefore] = useState<string>('');

  // Add / Edit Single Item Modal State
  const [isAddEditModalOpen, setIsAddEditModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Partial<InventoryItem> | null>(null);

  // CSV Import Confirmation Modal State
  const [isCsvConfirmOpen, setIsCsvConfirmOpen] = useState(false);
  const [csvDiffs, setCsvDiffs] = useState<CsvDiffItem[]>([]);
  const [pendingCsvItems, setPendingCsvItems] = useState<InventoryItem[]>([]);

  // Total archived items count across inventory
  const archivedCount = useMemo(() => {
    return inventoryItems.filter(i => Boolean(i.is_archived)).length;
  }, [inventoryItems]);

  // Filter Items by activeTab & showArchived & searchQuery & selectedBrand
  const tabItems = inventoryItems.filter(item => {
    const matchesTab = (item.type || 'supplement') === activeTab;
    const matchesArchive = showArchived ? Boolean(item.is_archived) : !item.is_archived;
    return matchesTab && matchesArchive;
  });

  // Extract unique sorted list of brands for current tabItems
  const availableBrands = useMemo(() => {
    const brands = new Set<string>();
    tabItems.forEach(item => {
      if (item.brand && item.brand.trim()) {
        brands.add(item.brand.trim());
      }
    });
    return Array.from(brands).sort((a, b) => a.localeCompare(b));
  }, [tabItems]);

  const filteredItems = tabItems.filter(item => {
    if (selectedBrand !== 'all' && (item.brand || '').trim() !== selectedBrand) {
      return false;
    }
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return (
      item.id.toLowerCase().includes(q) ||
      (item.brand || '').toLowerCase().includes(q) ||
      item.name.toLowerCase().includes(q) ||
      (item.variant_spec || '').toLowerCase().includes(q)
    );
  });

  // Sort Items
  const sortedItems = [...filteredItems].sort((a, b) => {
    let aVal: any = a[sortField as keyof InventoryItem];
    let bVal: any = b[sortField as keyof InventoryItem];

    if (sortField === 'landed') {
      aVal = calculateLandedCost(a.price_eur, a.rate, a.delivery_dzd);
      bVal = calculateLandedCost(b.price_eur, b.rate, b.delivery_dzd);
    } else if (sortField === 'margin') {
      const aLanded = calculateLandedCost(a.price_eur, a.rate, a.delivery_dzd);
      const bLanded = calculateLandedCost(b.price_eur, b.rate, b.delivery_dzd);
      aVal = calculateMargin(a.retail_dzd, aLanded);
      bVal = calculateMargin(b.retail_dzd, bLanded);
    }

    if (aVal === undefined || aVal === null) return 1;
    if (bVal === undefined || bVal === null) return -1;

    if (typeof aVal === 'string') {
      return sortAsc ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
    }
    return sortAsc ? aVal - bVal : bVal - aVal;
  });

  // Multi-Variant Batch Mode State
  const [isBatchMode, setIsBatchMode] = useState(false);
  const [batchVariantsText, setBatchVariantsText] = useState('');
  const variantInputRef = useRef<HTMLInputElement>(null);

  // Compute live list of variants entered in Batch mode
  const batchVariantsList = batchVariantsText
    .split(/[\n,]+/)
    .map(s => s.trim())
    .filter(Boolean);

  const toggleSort = (field: keyof InventoryItem | 'landed' | 'margin') => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  // Selection Helpers
  const isAllSelected = sortedItems.length > 0 && sortedItems.every(i => selectedSkuIds.includes(i.id));

  const toggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedSkuIds([]);
    } else {
      setSelectedSkuIds(sortedItems.map(i => i.id));
    }
  };

  const toggleSelectSku = (id: string) => {
    setSelectedSkuIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleBulkDeleteInventory = async () => {
    if (selectedSkuIds.length === 0) return;
    const count = selectedSkuIds.length;
    if (!confirm(`Are you sure you want to delete ${count} selected SKUs?`)) return;
    if (onDeleteBulkItems) {
      try {
        await onDeleteBulkItems(selectedSkuIds);
        setSelectedSkuIds([]);
        showToast(`✓ Deleted ${count} SKUs`);
      } catch (e) {
        showToast("Error deleting selected SKUs", "error");
      }
      return;
    }
    try {
      for (const id of selectedSkuIds) {
        await onDeleteItem(id);
      }
      setSelectedSkuIds([]);
      showToast(`✓ Deleted ${count} SKUs`);
    } catch (e) {
      showToast("Error deleting selected SKUs", "error");
    }
  };

  const handleBulkStockAdjust = async (amount: number) => {
    if (selectedSkuIds.length === 0) return;
    try {
      const updatedItems: InventoryItem[] = [];
      for (const id of selectedSkuIds) {
        const item = inventoryItems.find(i => i.id === id);
        if (item) {
          updatedItems.push({ ...item, stock: Math.max(0, (Number(item.stock) || 0) + amount) });
        }
      }
      if (updatedItems.length > 0) await onSaveBulkItems(updatedItems);
      setSelectedSkuIds([]);
      showToast(`✓ Updated stock by ${amount > 0 ? '+' : ''}${amount} for ${updatedItems.length} SKUs`);
    } catch (e) {
      showToast("Error updating stock", "error");
    }
  };

  const handleBulkTypeChange = async (newType: 'supplement' | 'snack' | 'wholesale') => {
    if (selectedSkuIds.length === 0) return;
    try {
      const updatedItems: InventoryItem[] = [];
      for (const id of selectedSkuIds) {
        const item = inventoryItems.find(i => i.id === id);
        if (item) {
          updatedItems.push({ ...item, type: newType });
        }
      }
      if (updatedItems.length > 0) await onSaveBulkItems(updatedItems);
      setSelectedSkuIds([]);
      showToast(`✓ Changed type to ${newType} for ${updatedItems.length} SKUs`);
    } catch (e) {
      showToast("Error updating type", "error");
    }
  };

  const handleToggleArchiveItem = async (item: InventoryItem) => {
    const nextState = !item.is_archived;
    await onSaveItem({ ...item, is_archived: nextState });
    showToast(
      nextState 
        ? `✓ Archived SKU [${item.id}] ${item.name}` 
        : `✓ Restored SKU [${item.id}] ${item.name} to active inventory`
    );
  };

  const handleBulkToggleArchive = async (targetArchivedState: boolean) => {
    if (selectedSkuIds.length === 0) return;
    const actionLabel = targetArchivedState ? 'archive' : 'restore';
    if (!confirm(`Are you sure you want to ${actionLabel} ${selectedSkuIds.length} selected SKUs?`)) return;
    try {
      const updatedItems: InventoryItem[] = [];
      for (const id of selectedSkuIds) {
        const item = inventoryItems.find(i => i.id === id);
        if (item) {
          updatedItems.push({ ...item, is_archived: targetArchivedState });
        }
      }
      if (updatedItems.length > 0) await onSaveBulkItems(updatedItems);
      setSelectedSkuIds([]);
      showToast(`✓ ${targetArchivedState ? 'Archived' : 'Restored'} ${updatedItems.length} SKUs`);
    } catch (e) {
      showToast("Error updating archive status", "error");
    }
  };

  // Open Modal for Add
  const handleOpenAddModal = () => {
    const nextSku = getNextSequentialSkuId('SUP-1001', inventoryItems, 0);
    setEditingItem({
      id: nextSku,
      type: activeTab,
      brand: '',
      name: '',
      variant_spec: '',
      size: '',
      price_eur: 0,
      rate: defaultEurRate,
      delivery_dzd: 0,
      retail_dzd: 0,
      stock: 0,
      stock_eu: 0,
      best_before: null
    });
    setIsBatchMode(false);
    setBatchVariantsText('');
    setIsAddEditModalOpen(true);
  };

  // Open Modal for Edit
  const handleOpenEditModal = (item: InventoryItem) => {
    setEditingItem({ ...item });
    setIsBatchMode(false);
    setBatchVariantsText('');
    setIsAddEditModalOpen(true);
  };

  // Quick Duplicate / Clone Item
  const handleDuplicateItem = (item: InventoryItem) => {
    const nextSku = getNextSequentialSkuId(item.id, inventoryItems, 1);
    setEditingItem({
      ...item,
      id: nextSku,
      variant_spec: '',
      stock: 0,
      stock_eu: 0,
      best_before: null // new SKU = new stock batch, don't inherit the date
    });
    setIsBatchMode(false);
    setBatchVariantsText('');
    setIsAddEditModalOpen(true);
    showToast(`✓ Cloned ${item.name} into ${nextSku}. Type new variant/flavor.`);
  };

  // Save Modal Item (Single)
  const handleSaveModalItem = async () => {
    if (!editingItem?.id?.trim() || !editingItem?.name?.trim()) {
      showToast("SKU ID and Name are required", "error");
      return;
    }

    const payload: InventoryItem = {
      id: editingItem.id.trim(),
      type: editingItem.type || activeTab,
      brand: editingItem.brand?.trim() || '',
      name: editingItem.name.trim(),
      variant_spec: editingItem.variant_spec?.trim() || null,
      size: editingItem.size?.trim() || null,
      price_eur: Number(editingItem.price_eur) || 0,
      rate: Number(editingItem.rate) || defaultEurRate,
      delivery_dzd: Number(editingItem.delivery_dzd) || 0,
      retail_dzd: Number(editingItem.retail_dzd) || 0,
      stock: Number(editingItem.stock) || 0,
      stock_eu: Number(editingItem.stock_eu) || 0,
      best_before: editingItem.best_before || null
    };

    await onSaveItem(payload);
    setIsAddEditModalOpen(false);
    showToast("✓ Inventory item saved!");
  };

  // Save & Add Next Variant (Sequential Workflow)
  const handleSaveAndAddNext = async () => {
    if (!editingItem?.id?.trim() || !editingItem?.name?.trim()) {
      showToast("SKU ID and Name are required", "error");
      return;
    }

    const payload: InventoryItem = {
      id: editingItem.id.trim(),
      type: editingItem.type || activeTab,
      brand: editingItem.brand?.trim() || '',
      name: editingItem.name.trim(),
      variant_spec: editingItem.variant_spec?.trim() || null,
      size: editingItem.size?.trim() || null,
      price_eur: Number(editingItem.price_eur) || 0,
      rate: Number(editingItem.rate) || defaultEurRate,
      delivery_dzd: Number(editingItem.delivery_dzd) || 0,
      retail_dzd: Number(editingItem.retail_dzd) || 0,
      stock: Number(editingItem.stock) || 0,
      stock_eu: Number(editingItem.stock_eu) || 0,
      best_before: editingItem.best_before || null
    };

    await onSaveItem(payload);
    const nextSku = getNextSequentialSkuId(payload.id, [...inventoryItems, payload], 1);

    setEditingItem({
      ...payload,
      id: nextSku,
      variant_spec: '',
      stock: 0,
      stock_eu: 0
    });

    showToast(`✓ Saved ${payload.id}! Ready for next variant/flavor (${nextSku}).`);
    setTimeout(() => {
      if (variantInputRef.current) variantInputRef.current.focus();
    }, 100);
  };

  // Save Batch Variants at Once
  const handleSaveBatchModal = async () => {
    if (!editingItem?.name?.trim()) {
      showToast("Product Name is required for Batch mode", "error");
      return;
    }

    if (batchVariantsList.length === 0) {
      showToast("Please enter at least one variant/flavor name", "error");
      return;
    }

    const baseSku = editingItem.id?.trim() || `SUP-1001`;
    const batchItems: InventoryItem[] = [];
    const tempInv = [...inventoryItems];

    for (let i = 0; i < batchVariantsList.length; i++) {
      const vName = batchVariantsList[i];
      const skuId = getNextSequentialSkuId(baseSku, tempInv, i);
      const newItem: InventoryItem = {
        id: skuId,
        type: editingItem.type || activeTab,
        brand: editingItem.brand?.trim() || '',
        name: editingItem.name.trim(),
        variant_spec: vName,
        size: editingItem.size?.trim() || null,
        price_eur: Number(editingItem.price_eur) || 0,
        rate: Number(editingItem.rate) || defaultEurRate,
        delivery_dzd: Number(editingItem.delivery_dzd) || 0,
        retail_dzd: Number(editingItem.retail_dzd) || 0,
        stock: Number(editingItem.stock) || 0,
        stock_eu: Number(editingItem.stock_eu) || 0,
        best_before: editingItem.best_before || null
      };

      batchItems.push(newItem);
      tempInv.push(newItem);
    }

    await onSaveBulkItems(batchItems);
    setIsAddEditModalOpen(false);
    setIsBatchMode(false);
    setBatchVariantsText('');
    showToast(`✓ Batch created ${batchItems.length} variant SKUs successfully!`);
  };

  // Save all spreadsheet draft edits to Database
  const handleSaveAllSpreadsheetEdits = async () => {
    const editedList = Object.values(pendingSpreadsheetEdits);
    if (editedList.length === 0) {
      showToast("No spreadsheet edits to save", "info");
      return;
    }

    await onSaveBulkItems(editedList);
    setPendingSpreadsheetEdits({});
    showToast(`✓ Saved all spreadsheet changes for ${editedList.length} items to database!`);
  };

  // Discard pending draft edits
  const handleDiscardSpreadsheetEdits = () => {
    setPendingSpreadsheetEdits({});
    showToast("Discarded pending spreadsheet edits.", "info");
  };

  // Spreadsheet Inline Edit Handler (Draft Accumulator)
  const handleSpreadsheetChange = (id: string, field: keyof InventoryItem, value: any) => {
    const base = pendingSpreadsheetEdits[id] || inventoryItems.find(x => x.id === id);
    if (!base) return;

    let parsedVal: any = value;
    if (['price_eur', 'rate', 'delivery_dzd', 'retail_dzd', 'stock', 'stock_eu'].includes(field)) {
      parsedVal = parseFloat(value) || 0;
    }

    const updatedItem: InventoryItem = {
      ...base,
      [field]: parsedVal
    };

    setPendingSpreadsheetEdits(prev => ({
      ...prev,
      [id]: updatedItem
    }));
  };

  // CSV Export Function
  const handleExportCsv = () => {
    const headers = [
      "SKU",
      "Brand",
      "Name",
      "Variant Spec",
      "Size",
      "Price EUR",
      "Rate",
      "Delivery DZD",
      "Retail DZD",
      "Stock EU",
      "Stock DZ",
      "Best Before",
      "Type",
      "Is Archived"
    ];

    const rows = filteredItems.map(item => [
      `"${item.id}"`,
      `"${(item.brand || '').replace(/"/g, '""')}"`,
      `"${(item.name || '').replace(/"/g, '""')}"`,
      `"${(item.variant_spec || '').replace(/"/g, '""')}"`,
      `"${(item.size || '').replace(/"/g, '""')}"`,
      item.price_eur,
      item.rate,
      item.delivery_dzd,
      item.retail_dzd,
      item.stock_eu || 0,
      item.stock || 0,
      item.best_before || '',
      item.type || 'supplement',
      item.is_archived ? 'true' : 'false'
    ]);

    const csvContent = [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    const blob = new Blob(["\uFEFF" + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `inventory_export_${activeTab}_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast("✓ CSV Export downloaded!");
  };

  // CSV Import Parser & Diff Detector
  const handleImportCsv = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target?.result as string;
      if (!content) return;

      const lines = content.split(/\r\n|\n/).filter(line => line.trim().length > 0);
      if (lines.length <= 1) {
        showToast("CSV file is empty or invalid", "error");
        return;
      }

      // Parse Header
      const headerCols = lines[0].split(",").map(c => c.replace(/^"|"$/g, '').trim().toLowerCase());

      const findIdx = (possibleNames: string[]) => {
        return headerCols.findIndex(c => possibleNames.includes(c));
      };

      const skuIdx = findIdx(["sku", "id"]);
      const brandIdx = findIdx(["brand"]);
      const nameIdx = findIdx(["name", "product name", "product_name"]);
      const varIdx = findIdx(["variant spec", "variant_spec", "variant"]);
      const sizeIdx = findIdx(["size"]);
      const eurIdx = findIdx(["price eur", "price_eur", "price (€)", "price_euro"]);
      const rateIdx = findIdx(["rate"]);
      const delIdx = findIdx(["delivery dzd", "delivery_dzd", "delivery"]);
      const retailIdx = findIdx(["retail dzd", "retail_dzd", "retail (da)", "retail"]);
      const stockEuIdx = findIdx(["stock eu", "stock_eu", "eu"]);
      const stockDzIdx = findIdx(["stock dz", "stock_dz", "stock", "dz"]);
      const typeIdx = findIdx(["type"]);
      const archivedIdx = findIdx(["is archived", "is_archived", "archived"]);
      const bestBeforeIdx = findIdx(["best before", "best_before", "bestbefore", "expiry", "expiry date", "expiry_date", "expiration"]);

      if (skuIdx === -1 || nameIdx === -1) {
        showToast("CSV must contain SKU and Name columns", "error");
        return;
      }

      const parseLine = (lineStr: string) => {
        const regex = /(?:,|\n|^)("(?:(?:"")*[^"]*)*"|[^",\n]*|(?:\n|$))/g;
        const matches: string[] = [];
        let m;
        while ((m = regex.exec(lineStr)) !== null) {
          let val = m[1];
          if (val.startsWith('"') && val.endsWith('"')) {
            val = val.substring(1, val.length - 1).replace(/""/g, '"');
          }
          matches.push(val.trim());
        }
        return matches;
      };

      // Normalise date cells to YYYY-MM-DD (accepts YYYY-MM-DD and DD/MM/YYYY).
      const normalizeDate = (raw: string): string | null => {
        const v = (raw || '').trim();
        if (!v) return null;
        if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
        const dmy = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
        if (dmy) {
          const [, dd, mm, yyyy] = dmy;
          return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
        }
        return null;
      };

      const parsedItems: InventoryItem[] = [];
      const diffs: CsvDiffItem[] = [];

      for (let i = 1; i < lines.length; i++) {
        const cols = parseLine(lines[i]);
        if (cols.length < 3) continue;

        const id = (cols[skuIdx] || "").trim();
        const name = (cols[nameIdx] || "").trim();
        if (!id || !name) continue;

        const itemPayload: InventoryItem = {
          id,
          brand: (cols[brandIdx] || "").trim(),
          name,
          variant_spec: (cols[varIdx] || "").trim() || null,
          size: (cols[sizeIdx] || "").trim() || null,
          price_eur: parseFloat(cols[eurIdx]) || 0,
          rate: parseFloat(cols[rateIdx]) || defaultEurRate,
          delivery_dzd: parseFloat(cols[delIdx]) || 0,
          retail_dzd: parseFloat(cols[retailIdx]) || 0,
          stock_eu: parseInt(cols[stockEuIdx]) || 0,
          stock: parseInt(cols[stockDzIdx]) || 0,
          type: (cols[typeIdx] || activeTab) as 'supplement' | 'snack' | 'wholesale',
          is_archived: archivedIdx !== -1 ? (cols[archivedIdx] || '').trim().toLowerCase() === 'true' : undefined,
          _lastUpdated: new Date().toISOString()
        };

        // Best Before: parse when the CSV has the column; otherwise preserve the
        // existing stored date (the save upserts whole rows, so undefined here
        // would wipe dates on every import from a spreadsheet lacking the column).
        const prevBestBefore = inventoryItems.find(x => x.id.toLowerCase() === id.toLowerCase())?.best_before;
        if (bestBeforeIdx !== -1) {
          itemPayload.best_before = normalizeDate(cols[bestBeforeIdx] || '');
        } else {
          itemPayload.best_before = prevBestBefore ?? null;
        }

        parsedItems.push(itemPayload);

        const existing = inventoryItems.find(x => x.id.toLowerCase() === id.toLowerCase());
        if (!existing) {
          diffs.push({
            item: itemPayload,
            status: 'NEW',
            changesText: `➕ New SKU [${id}]: ${itemPayload.brand ? itemPayload.brand + ' - ' : ''}${name} — Stock EU: ${itemPayload.stock_eu}, Stock DZ: ${itemPayload.stock}`
          });
        } else {
          const fieldChanges: string[] = [];
          if (existing.brand !== itemPayload.brand) fieldChanges.push(`Brand: "${existing.brand}" → "${itemPayload.brand}"`);
          if (existing.name !== itemPayload.name) fieldChanges.push(`Name: "${existing.name}" → "${itemPayload.name}"`);
          if (existing.price_eur !== itemPayload.price_eur) fieldChanges.push(`Price €: ${existing.price_eur} → ${itemPayload.price_eur}`);
          if (existing.retail_dzd !== itemPayload.retail_dzd) fieldChanges.push(`Retail: ${existing.retail_dzd} → ${itemPayload.retail_dzd} DA`);
          if (existing.stock_eu !== itemPayload.stock_eu) fieldChanges.push(`Stock EU: ${existing.stock_eu} → ${itemPayload.stock_eu}`);
          if (existing.stock !== itemPayload.stock) fieldChanges.push(`Stock DZ: ${existing.stock} → ${itemPayload.stock}`);
          if (bestBeforeIdx !== -1 && (existing.best_before || null) !== (itemPayload.best_before || null))
            fieldChanges.push(`Best Before: ${existing.best_before || '—'} → ${itemPayload.best_before || '—'}`);
          if (archivedIdx !== -1 && Boolean(existing.is_archived) !== Boolean(itemPayload.is_archived))
            fieldChanges.push(`Archived: ${existing.is_archived ? 'yes' : 'no'} → ${itemPayload.is_archived ? 'yes' : 'no'}`);

          if (fieldChanges.length > 0) {
            diffs.push({
              item: itemPayload,
              status: 'MODIFIED',
              changesText: fieldChanges.join(" | ")
            });
          }
        }
      }

      if (diffs.length === 0) {
        showToast("No new items or changes detected in CSV", "info");
        return;
      }

      // Only save rows that are new or have changed — not unchanged rows
      setPendingCsvItems(diffs.map(d => d.item));
      setCsvDiffs(diffs);
      setIsCsvConfirmOpen(true);
    };

    reader.readAsText(file);
    event.target.value = "";
  };

  const handleConfirmSaveCsv = async () => {
    if (!pendingCsvItems.length) return;
    const savedCount = pendingCsvItems.length;
    await onSaveBulkItems(pendingCsvItems);
    setIsCsvConfirmOpen(false);
    setPendingCsvItems([]);
    setCsvDiffs([]);
    showToast(`✓ ${savedCount} CSV inventory items imported and saved!`);
  };

  // Bulk Restock Execution
  const handleConfirmBulkRestock = async () => {
    const itemsToUpdate: InventoryItem[] = [];

    Object.entries(bulkRestockQtys).forEach(([id, addQty]) => {
      if (addQty && addQty !== 0) {
        const item = inventoryItems.find(x => x.id === id);
        if (item) {
          const updated: InventoryItem = {
            ...item,
            stock: bulkRestockTarget === 'dz' ? (item.stock + addQty) : item.stock,
            stock_eu: bulkRestockTarget === 'eu' ? ((item.stock_eu || 0) + addQty) : (item.stock_eu || 0),
            best_before: bulkRestockBestBefore || item.best_before || null,
            _lastUpdated: new Date().toISOString()
          };
          itemsToUpdate.push(updated);
        }
      }
    });

    if (itemsToUpdate.length > 0) {
      await onSaveBulkItems(itemsToUpdate);
      showToast(`✓ Bulk restock updated ${itemsToUpdate.length} SKUs!`);
    }

    setIsBulkRestockOpen(false);
    setBulkRestockQtys({});
    setBulkRestockBestBefore('');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Inventory Manager</h1>
          <p className="text-xs text-slate-500 mt-0.5">Manage SKU pricing, landed costs, EU/DZ stock levels & margin calculations.</p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">

          <button
            onClick={() => setIsBulkRestockOpen(true)}
            className="flex items-center gap-1.5 bg-purple-700 hover:bg-purple-800 text-white font-semibold text-xs px-3 py-2 rounded-xl shadow-sm transition-all"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span>Bulk Restock</span>
          </button>

          <button
            onClick={() => {
              if (isSpreadsheetMode && Object.keys(pendingSpreadsheetEdits).length > 0) {
                if (confirm("Save pending spreadsheet changes to database before exiting?")) {
                  handleSaveAllSpreadsheetEdits();
                }
              }
              setIsSpreadsheetMode(!isSpreadsheetMode);
            }}
            className={`flex items-center gap-1.5 font-semibold text-xs px-3 py-2 rounded-xl border transition-all ${
              isSpreadsheetMode
                ? 'bg-amber-100 border-amber-300 text-amber-900 font-bold'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{isSpreadsheetMode ? 'Exit Excel Edit' : 'Excel Edit Mode'}</span>
          </button>

          {/* Explicit Save Button for Spreadsheet Mode Edits */}
          {isSpreadsheetMode && Object.keys(pendingSpreadsheetEdits).length > 0 && (
            <div className="flex items-center gap-1 animate-in fade-in zoom-in-95">
              <button
                onClick={handleSaveAllSpreadsheetEdits}
                className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs px-3.5 py-2 rounded-xl shadow-md transition-all animate-pulse"
                title="Commit all spreadsheet inline edits to database"
              >
                <Check className="w-4 h-4" />
                <span>Save All Edits ({Object.keys(pendingSpreadsheetEdits).length})</span>
              </button>
              <button
                onClick={handleDiscardSpreadsheetEdits}
                className="p-2 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-xl text-xs transition-all"
                title="Discard draft edits"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <button
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-semibold text-xs px-3 py-2 rounded-xl shadow-sm transition-all"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Export CSV</span>
          </button>

          <label className="flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs px-3 py-2 rounded-xl shadow-sm cursor-pointer transition-all">
            <Upload className="w-3.5 h-3.5" />
            <span>Import CSV</span>
            <input type="file" accept=".csv" className="hidden" onChange={handleImportCsv} />
          </label>

          <button
            onClick={handleOpenAddModal}
            className="flex items-center gap-1.5 bg-red-700 hover:bg-red-800 text-white font-semibold text-xs px-4 py-2 rounded-xl shadow-sm transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Add SKU</span>
          </button>
        </div>
      </div>

      {/* Tabs & Search Filter */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col lg:flex-row gap-3 items-center justify-between">
        {/* Category Segment Tabs & Archived Toggle */}
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <div className="flex p-1 bg-slate-100 rounded-xl gap-1 flex-1 sm:flex-none">
            <button
              onClick={() => {
                setActiveTab('supplement');
                setSelectedBrand('all');
              }}
              className={`flex-1 sm:flex-none px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'supplement' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Supplements ({inventoryItems.filter(i => (i.type || 'supplement') === 'supplement' && (!showArchived ? !i.is_archived : Boolean(i.is_archived))).length})
            </button>
            <button
              onClick={() => {
                setActiveTab('snack');
                setSelectedBrand('all');
              }}
              className={`flex-1 sm:flex-none px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'snack' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Snacks & Bars ({inventoryItems.filter(i => i.type === 'snack' && (!showArchived ? !i.is_archived : Boolean(i.is_archived))).length})
            </button>
            <button
              onClick={() => {
                setActiveTab('wholesale');
                setSelectedBrand('all');
              }}
              className={`flex-1 sm:flex-none px-4 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'wholesale' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Wholesale ({inventoryItems.filter(i => (i.type || '') === 'wholesale' && (!showArchived ? !i.is_archived : Boolean(i.is_archived))).length})
            </button>
          </div>

          {/* Archived Toggle Button */}
          <button
            onClick={() => {
              setShowArchived(!showArchived);
              setSelectedBrand('all');
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 border ${
              showArchived
                ? 'bg-amber-500 text-white border-amber-600 shadow-sm'
                : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
            }`}
            title={showArchived ? "Switch to Active Inventory" : "View Archived Products"}
          >
            <Archive className="w-3.5 h-3.5" />
            <span>{showArchived ? 'Archived View' : 'Archived'}</span>
            <span className={`px-1.5 py-0.5 text-[10px] rounded-full font-extrabold ${
              showArchived ? 'bg-white/30 text-white' : 'bg-amber-100 text-amber-800'
            }`}>
              {archivedCount}
            </span>
          </button>
        </div>

        {/* Brand & Search Controls */}
        <div className="flex flex-col sm:flex-row items-center gap-2.5 w-full lg:w-auto">
          {/* Brand Filter Dropdown */}
          <div className="relative w-full sm:w-56">
            <Filter className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
            <select
              value={selectedBrand}
              onChange={(e) => setSelectedBrand(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-8 pr-7 py-1.5 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-red-600/20 cursor-pointer appearance-none"
            >
              <option value="all">All Brands ({tabItems.length})</option>
              {availableBrands.map(brand => {
                const count = tabItems.filter(i => (i.brand || '').trim() === brand).length;
                return (
                  <option key={brand} value={brand}>
                    {brand} ({count})
                  </option>
                );
              })}
            </select>
            <div className="absolute right-3 top-2.5 pointer-events-none text-slate-400">
              <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 20 20">
                <path d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" />
              </svg>
            </div>
          </div>

          {/* Search */}
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search by SKU, Brand, or Name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-600/20"
            />
          </div>
        </div>
      </div>

      {/* Inventory Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="overflow-x-auto thin-scrollbar border border-slate-200/80 rounded-2xl bg-white shadow-xs">
          <table className="w-full text-xs text-left text-slate-700 min-w-[850px]">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="p-3 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={isAllSelected}
                    onChange={toggleSelectAll}
                    className="w-4 h-4 rounded border-slate-300 text-red-600 focus:ring-red-500 cursor-pointer"
                  />
                </th>
                <th className="p-3 cursor-pointer hover:bg-slate-100" onClick={() => toggleSort('id')}>
                  <div className="flex items-center gap-1">
                    <span>SKU</span>
                    {sortField === 'id' && (sortAsc ? '▲' : '▼')}
                  </div>
                </th>
                <th className="p-3 cursor-pointer hover:bg-slate-100" onClick={() => toggleSort('brand')}>
                  <div className="flex items-center gap-1">
                    <span>Brand</span>
                    {sortField === 'brand' && (sortAsc ? '▲' : '▼')}
                  </div>
                </th>
                <th className="p-3 cursor-pointer hover:bg-slate-100" onClick={() => toggleSort('name')}>
                  <div className="flex items-center gap-1">
                    <span>Product Name</span>
                    {sortField === 'name' && (sortAsc ? '▲' : '▼')}
                  </div>
                </th>
                <th className="p-3">Variant / Spec</th>
                <th className="p-3">Size</th>
                <th className="p-3 cursor-pointer hover:bg-slate-100" onClick={() => toggleSort('price_eur')}>
                  <div className="flex items-center gap-1">
                    <span>Price (€)</span>
                    {sortField === 'price_eur' && (sortAsc ? '▲' : '▼')}
                  </div>
                </th>
                <th className="p-3">Rate</th>
                <th className="p-3">Delivery</th>
                <th className="p-3 cursor-pointer hover:bg-slate-100" onClick={() => toggleSort('landed')}>
                  <div className="flex items-center gap-1">
                    <span>Landed (DA)</span>
                    {sortField === 'landed' && (sortAsc ? '▲' : '▼')}
                  </div>
                </th>
                <th className="p-3 cursor-pointer hover:bg-slate-100" onClick={() => toggleSort('retail_dzd')}>
                  <div className="flex items-center gap-1">
                    <span>Retail (DA)</span>
                    {sortField === 'retail_dzd' && (sortAsc ? '▲' : '▼')}
                  </div>
                </th>
                <th className="p-3 cursor-pointer hover:bg-slate-100" onClick={() => toggleSort('margin')}>
                  <div className="flex items-center gap-1">
                    <span>Margin</span>
                    {sortField === 'margin' && (sortAsc ? '▲' : '▼')}
                  </div>
                </th>
                <th className="p-3 text-center cursor-pointer hover:bg-slate-100" onClick={() => toggleSort('stock_eu')}>
                  <div className="flex items-center justify-center gap-1">
                    <span>EU Stock</span>
                    {sortField === 'stock_eu' && (sortAsc ? '▲' : '▼')}
                  </div>
                </th>
                <th className="p-3 text-center cursor-pointer hover:bg-slate-100" onClick={() => toggleSort('stock')}>
                  <div className="flex items-center justify-center gap-1">
                    <span>DZ Stock</span>
                    {sortField === 'stock' && (sortAsc ? '▲' : '▼')}
                  </div>
                </th>
                <th className="p-3 text-center cursor-pointer hover:bg-slate-100" onClick={() => toggleSort('best_before')}>
                  <div className="flex items-center justify-center gap-1">
                    <span>Best Before</span>
                    {sortField === 'best_before' && (sortAsc ? '▲' : '▼')}
                  </div>
                </th>
                <th className="p-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sortedItems.map((item) => {
                const displayItem = pendingSpreadsheetEdits[item.id] || item;
                const isModified = Boolean(pendingSpreadsheetEdits[item.id]);
                const isSelected = selectedSkuIds.includes(item.id);

                const landed = calculateLandedCost(displayItem.price_eur, displayItem.rate, displayItem.delivery_dzd);
                const margin = calculateMargin(displayItem.retail_dzd, landed);
                const marginPct = calculateMarginPct(displayItem.retail_dzd, margin).toFixed(1);

                const bbLevel = getBestBeforeLevel(displayItem.best_before);
                const bbDays = getDaysUntilBestBefore(displayItem.best_before);
                const isExpiringSoon = bbLevel === 'expired' || bbLevel === 'critical';

                return (
                  <tr
                    key={item.id}
                    className={
                      isSelected
                        ? 'bg-red-50/50 hover:bg-red-100/50 transition-colors font-medium'
                        : isModified
                        ? 'bg-amber-50/70 hover:bg-amber-100/70 transition-colors border-l-4 border-l-amber-500 font-medium'
                        : isExpiringSoon
                        ? 'bg-rose-50/40 hover:bg-rose-100/50 transition-colors border-l-4 border-l-rose-500'
                        : 'hover:bg-slate-50/80 transition-colors'
                    }
                  >
                    {/* Checkbox */}
                    <td className="p-3 text-center">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectSku(item.id)}
                        className="w-4 h-4 rounded border-slate-300 text-red-600 focus:ring-red-500 cursor-pointer"
                      />
                    </td>

                    {/* SKU */}
                    <td className="p-3 font-bold text-slate-900 flex items-center gap-1.5">
                      <span>{item.id}</span>
                      {isModified && (
                        <span className="text-[10px] font-black bg-amber-200 text-amber-900 px-1.5 py-0.2 rounded">
                          EDITED
                        </span>
                      )}
                    </td>

                    {/* Brand */}
                    <td className="p-3">
                      {isSpreadsheetMode ? (
                        <input
                          type="text"
                          value={displayItem.brand || ''}
                          onChange={(e) => handleSpreadsheetChange(item.id, 'brand', e.target.value)}
                          className="w-full bg-amber-50/80 border border-amber-300 rounded px-1.5 py-1 text-xs font-bold text-slate-900 focus:ring-2 focus:ring-amber-500/20"
                        />
                      ) : (
                        <span className="font-semibold text-slate-900">{displayItem.brand || '—'}</span>
                      )}
                    </td>

                    {/* Name */}
                    <td className="p-3">
                      {isSpreadsheetMode ? (
                        <input
                          type="text"
                          value={displayItem.name || ''}
                          onChange={(e) => handleSpreadsheetChange(item.id, 'name', e.target.value)}
                          className="w-full bg-amber-50/80 border border-amber-300 rounded px-1.5 py-1 text-xs font-bold text-slate-900 focus:ring-2 focus:ring-amber-500/20"
                        />
                      ) : (
                        <span className="font-bold text-slate-900">{displayItem.name}</span>
                      )}
                    </td>

                    {/* Variant Spec */}
                    <td className="p-3">
                      {isSpreadsheetMode ? (
                        <input
                          type="text"
                          value={displayItem.variant_spec || ''}
                          onChange={(e) => handleSpreadsheetChange(item.id, 'variant_spec', e.target.value)}
                          className="w-full bg-amber-50/80 border border-amber-300 rounded px-1.5 py-1 text-xs font-medium text-slate-900 focus:ring-2 focus:ring-amber-500/20"
                        />
                      ) : (
                        <span className="text-slate-600">{displayItem.variant_spec || '—'}</span>
                      )}
                    </td>

                    {/* Size */}
                    <td className="p-3">
                      {isSpreadsheetMode ? (
                        <input
                          type="text"
                          value={displayItem.size || ''}
                          onChange={(e) => handleSpreadsheetChange(item.id, 'size', e.target.value)}
                          className="w-full bg-amber-50/80 border border-amber-300 rounded px-1.5 py-1 text-xs font-medium text-slate-900 focus:ring-2 focus:ring-amber-500/20"
                        />
                      ) : (
                        <span className="text-slate-600">{displayItem.size || '—'}</span>
                      )}
                    </td>

                    {/* Price EUR */}
                    <td className="p-3">
                      {isSpreadsheetMode ? (
                        <input
                          type="number"
                          step="any"
                          value={displayItem.price_eur !== undefined ? displayItem.price_eur : ''}
                          onChange={(e) => handleSpreadsheetChange(item.id, 'price_eur', e.target.value)}
                          className="w-20 bg-amber-50/80 border border-amber-300 rounded px-1.5 py-1 text-xs font-bold text-slate-900 focus:ring-2 focus:ring-amber-500/20"
                        />
                      ) : (
                        <span className="font-semibold text-slate-900">€ {displayItem.price_eur ? Number(displayItem.price_eur).toFixed(2) : '0.00'}</span>
                      )}
                    </td>

                    {/* Rate */}
                    <td className="p-3">
                      {isSpreadsheetMode ? (
                        <input
                          type="number"
                          step="any"
                          value={displayItem.rate !== undefined ? displayItem.rate : ''}
                          onChange={(e) => handleSpreadsheetChange(item.id, 'rate', e.target.value)}
                          className="w-16 bg-amber-50/80 border border-amber-300 rounded px-1.5 py-1 text-xs font-medium text-slate-900 focus:ring-2 focus:ring-amber-500/20"
                        />
                      ) : (
                        <span className="text-slate-500">{displayItem.rate || defaultEurRate}</span>
                      )}
                    </td>

                    {/* Delivery */}
                    <td className="p-3">
                      {isSpreadsheetMode ? (
                        <input
                          type="number"
                          value={displayItem.delivery_dzd !== undefined ? displayItem.delivery_dzd : ''}
                          onChange={(e) => handleSpreadsheetChange(item.id, 'delivery_dzd', e.target.value)}
                          className="w-20 bg-amber-50/80 border border-amber-300 rounded px-1.5 py-1 text-xs font-medium text-slate-900 focus:ring-2 focus:ring-amber-500/20"
                        />
                      ) : (
                        <span className="text-slate-600">{Number(displayItem.delivery_dzd || 0).toLocaleString('fr-DZ')} DA</span>
                      )}
                    </td>

                    {/* Landed DA */}
                    <td className="p-3 font-semibold text-slate-900">{landed.toLocaleString('fr-DZ')} DA</td>

                    {/* Retail DA */}
                    <td className="p-3">
                      {isSpreadsheetMode ? (
                        <input
                          type="number"
                          value={displayItem.retail_dzd !== undefined ? displayItem.retail_dzd : ''}
                          onChange={(e) => handleSpreadsheetChange(item.id, 'retail_dzd', e.target.value)}
                          className="w-24 bg-amber-50/80 border border-amber-300 rounded px-1.5 py-1 text-xs font-black text-slate-950 focus:ring-2 focus:ring-amber-500/20"
                        />
                      ) : (
                        <span className="font-bold text-slate-900">{Number(displayItem.retail_dzd || 0).toLocaleString('fr-DZ')} DA</span>
                      )}
                    </td>

                    {/* Margin */}
                    <td className="p-3">
                      <div className={`font-bold ${margin >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {margin >= 0 ? '+' : ''}{margin.toLocaleString('fr-DZ')} DA ({marginPct}%)
                      </div>
                    </td>

                    {/* EU Stock */}
                    <td className="p-3 text-center">
                      {isSpreadsheetMode ? (
                        <input
                          type="number"
                          value={displayItem.stock_eu !== undefined ? displayItem.stock_eu : ''}
                          onChange={(e) => handleSpreadsheetChange(item.id, 'stock_eu', e.target.value)}
                          className="w-16 text-center bg-amber-50/80 border border-amber-300 rounded px-1 py-1 text-xs font-semibold text-slate-900 focus:ring-2 focus:ring-amber-500/20"
                        />
                      ) : (
                        <span className="text-slate-600 font-semibold">{displayItem.stock_eu || 0}</span>
                      )}
                    </td>

                    {/* DZ Stock */}
                    <td className="p-3 text-center">
                      {isSpreadsheetMode ? (
                        <input
                          type="number"
                          value={displayItem.stock !== undefined ? displayItem.stock : ''}
                          onChange={(e) => handleSpreadsheetChange(item.id, 'stock', e.target.value)}
                          className="w-16 text-center bg-amber-50/80 border border-amber-300 rounded px-1 py-1 text-xs font-semibold text-slate-900 focus:ring-2 focus:ring-amber-500/20"
                        />
                      ) : (
                        <span className="text-emerald-700 font-bold">{displayItem.stock || 0}</span>
                      )}
                    </td>

                    {/* Best Before */}
                    <td className="p-3 text-center">
                      {isSpreadsheetMode ? (
                        <input
                          type="date"
                          value={displayItem.best_before || ''}
                          onChange={(e) => handleSpreadsheetChange(item.id, 'best_before', e.target.value || null)}
                          className="w-32 text-center bg-amber-50/80 border border-amber-300 rounded px-1 py-1 text-xs font-semibold text-slate-900 focus:ring-2 focus:ring-amber-500/20"
                        />
                      ) : displayItem.best_before ? (
                        <span
                          className={`font-bold ${
                            bbLevel === 'expired' || bbLevel === 'critical'
                              ? 'text-rose-700'
                              : bbLevel === 'warning'
                              ? 'text-amber-600'
                              : 'text-slate-700'
                          }`}
                          title={bbLevel === 'expired'
                            ? `Expired ${Math.abs(bbDays!)} day${Math.abs(bbDays!) !== 1 ? 's' : ''} ago`
                            : bbDays === 0
                            ? 'Expires today'
                            : `${bbDays} day${bbDays! !== 1 ? 's' : ''} remaining`}
                        >
                          {displayItem.best_before}
                          {bbLevel === 'expired' && (
                            <span className="block text-[10px] font-black text-rose-600 uppercase">Expired</span>
                          )}
                          {bbLevel === 'critical' && (
                            <span className="block text-[10px] font-bold text-rose-500">
                              {bbDays === 0 ? 'Today' : `${bbDays}d left`}
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="text-slate-300 font-medium">—</span>
                      )}
                    </td>

                    {/* Actions */}
                    <td className="p-3 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          onClick={() => handleToggleArchiveItem(item)}
                          className={`p-2 rounded transition-colors ${
                            item.is_archived
                              ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                              : 'bg-amber-50 hover:bg-amber-100 text-amber-700'
                          }`}
                          title={item.is_archived ? "Restore to active inventory" : "Archive product"}
                        >
                          {item.is_archived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          onClick={() => handleDuplicateItem(item)}
                          className="p-2 bg-amber-50 hover:bg-amber-100 text-amber-700 rounded transition-colors"
                          title="Duplicate / Clone SKU"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleOpenEditModal(item)}
                          className="p-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded transition-colors"
                          title="Edit SKU"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => {
                            if (confirm(`Delete SKU [${item.id}]?`)) onDeleteItem(item.id);
                          }}
                          className="p-2 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded transition-colors"
                          title="Delete SKU"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {sortedItems.length === 0 && (
                <tr>
                  <td colSpan={15} className="p-12 text-center space-y-4">
                    <div className="text-slate-400 font-medium text-sm">
                      {showArchived 
                        ? `No archived items found in ${activeTab}s.`
                        : `No active inventory items found for ${activeTab}s.`
                      }
                    </div>
                    <div className="flex items-center justify-center gap-3 flex-wrap">
                      <label className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold rounded-xl text-xs cursor-pointer flex items-center gap-2">
                        <Upload className="w-4 h-4" />
                        <span>Import Inventory CSV File</span>
                        <input type="file" accept=".csv" className="hidden" onChange={handleImportCsv} />
                      </label>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sticky Floating Bulk Action Bar for Inventory */}
      {selectedSkuIds.length > 0 && (
        <div className="fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] md:bottom-6 left-1/2 -translate-x-1/2 z-40 bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-2xl border border-slate-700 flex items-center justify-between gap-3 max-w-2xl w-[94vw] animate-in slide-in-from-bottom-4">
          <span className="text-xs font-black bg-red-600 px-2.5 py-1 rounded-lg shrink-0">
            {selectedSkuIds.length} SKUs Selected
          </span>

          <div className="flex items-center gap-2 flex-1 justify-end overflow-x-auto text-xs">
            {/* Bulk Archive / Restore Button */}
            <button
              onClick={() => handleBulkToggleArchive(!showArchived)}
              className={`px-3 py-1.5 font-bold text-xs rounded-xl flex items-center gap-1 transition-colors shrink-0 ${
                showArchived
                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  : 'bg-amber-600 hover:bg-amber-500 text-white'
              }`}
              title={showArchived ? "Restore selected SKUs to active inventory" : "Archive selected SKUs"}
            >
              {showArchived ? <RotateCcw className="w-3.5 h-3.5" /> : <Archive className="w-3.5 h-3.5" />}
              <span>{showArchived ? 'Restore' : 'Archive'}</span>
            </button>

            {/* Bulk Restock Stock Pill Buttons */}
            <div className="flex items-center gap-1 bg-slate-800 p-1 rounded-xl shrink-0">
              <span className="text-[10px] text-slate-400 font-bold px-1 hidden sm:inline">Stock:</span>
              <button
                type="button"
                onClick={() => handleBulkStockAdjust(5)}
                className="px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold rounded-lg transition-colors"
                title="Add +5 DZ stock to all selected SKUs"
              >
                +5 DZ
              </button>
              <button
                type="button"
                onClick={() => handleBulkStockAdjust(10)}
                className="px-2 py-1 bg-emerald-700 hover:bg-emerald-600 text-white text-[10px] font-bold rounded-lg transition-colors"
                title="Add +10 DZ stock to all selected SKUs"
              >
                +10 DZ
              </button>
              <button
                type="button"
                onClick={() => handleBulkStockAdjust(-1)}
                className="px-2 py-1 bg-slate-700 hover:bg-slate-600 text-slate-200 text-[10px] font-bold rounded-lg transition-colors"
                title="Subtract -1 DZ stock from all selected SKUs"
              >
                -1 DZ
              </button>
            </div>

            {/* Bulk Type Change Selector */}
            <select
              onChange={(e) => {
                if (e.target.value) {
                  handleBulkTypeChange(e.target.value as 'supplement' | 'snack' | 'wholesale');
                  e.target.value = '';
                }
              }}
              className="bg-slate-800 text-white font-bold text-xs px-2.5 py-1.5 rounded-xl border border-slate-700 focus:outline-none cursor-pointer shrink-0"
            >
              <option value="">Set Type...</option>
              <option value="supplement">💊 Supplement</option>
              <option value="snack">🍫 Snack & Bar</option>
              <option value="wholesale">📦 Wholesale</option>
            </select>

            <button
              onClick={handleBulkDeleteInventory}
              className="px-3 py-1.5 bg-rose-600/90 hover:bg-rose-600 text-white font-bold text-xs rounded-xl flex items-center gap-1 transition-colors shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Delete</span>
            </button>
          </div>

          <button
            onClick={() => setSelectedSkuIds([])}
            className="text-slate-400 hover:text-white p-1 rounded-lg shrink-0"
            title="Clear Selection"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Sticky Floating Save Bar for Excel Edit Mode */}
      {isSpreadsheetMode && Object.keys(pendingSpreadsheetEdits).length > 0 && (
        <div className="fixed bottom-24 md:bottom-6 left-3 right-3 md:left-auto md:right-6 z-40 bg-slate-900 text-white p-3.5 sm:px-5 sm:py-3 rounded-2xl shadow-2xl border border-slate-700 flex flex-col sm:flex-row items-center justify-between gap-3 animate-in slide-in-from-bottom-5">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
            <span className="text-xs font-bold">{Object.keys(pendingSpreadsheetEdits).length} inventory item(s) modified</span>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              onClick={handleDiscardSpreadsheetEdits}
              className="flex-1 sm:flex-initial px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition-all text-center"
            >
              Discard
            </button>
            <button
              onClick={handleSaveAllSpreadsheetEdits}
              className="flex-1 sm:flex-initial px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-extrabold shadow-sm flex items-center justify-center gap-1.5 transition-all"
            >
              <Check className="w-4 h-4" />
              <span>Save All to Database</span>
            </button>
          </div>
        </div>
      )}

      {/* ── CSV CONFIRMATION & DIFF PREVIEW MODAL ── */}
      {isCsvConfirmOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-2xl w-full max-h-[calc(100dvh-1rem)] sm:max-h-[85vh] overflow-hidden flex flex-col animate-in fade-in zoom-in-95">
            <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Confirm CSV Import & Changes</h3>
                <p className="text-xs text-slate-500 mt-0.5">Review detected updates before committing changes to inventory.</p>
              </div>
              <button onClick={() => setIsCsvConfirmOpen(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 flex-1 text-xs">
              {csvDiffs.map((diff, idx) => (
                <div
                  key={idx}
                  className={`p-3 rounded-xl border ${
                    diff.status === 'NEW'
                      ? 'bg-emerald-50/60 border-emerald-200 text-emerald-950'
                      : 'bg-amber-50/60 border-amber-200 text-amber-950'
                  }`}
                >
                  <div className="font-bold mb-1 flex items-center justify-between">
                    <span>{diff.item.brand ? diff.item.brand + ' - ' : ''}{diff.item.name}</span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-black ${
                      diff.status === 'NEW' ? 'bg-emerald-200 text-emerald-800' : 'bg-amber-200 text-amber-800'
                    }`}>
                      {diff.status}
                    </span>
                  </div>
                  <div className="font-medium text-xs opacity-90">{diff.changesText}</div>
                </div>
              ))}
            </div>

            <div className="p-5 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between">
              <button
                onClick={() => setIsCsvConfirmOpen(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmSaveCsv}
                className="px-6 py-2 bg-red-700 hover:bg-red-800 text-white font-bold text-xs rounded-xl shadow-sm flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Save All Changes ({pendingCsvItems.length} SKUs)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── BULK RESTOCK MODAL ── */}
      {isBulkRestockOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-3xl w-full max-h-[calc(100dvh-1rem)] sm:max-h-[85vh] overflow-hidden flex flex-col animate-in fade-in zoom-in-95">
            <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Bulk Restock Inventory</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {selectedSkuIds.length > 0
                    ? `Showing ${selectedSkuIds.length} selected SKU${selectedSkuIds.length !== 1 ? 's' : ''}.`
                    : 'Quickly add quantities to EU or DZ stock across multiple SKUs.'}
                </p>
              </div>
              <button onClick={() => setIsBulkRestockOpen(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
              <div className="flex items-center gap-3">
                <span className="font-bold text-slate-700">Target Warehouse Stock:</span>
                <button
                  onClick={() => setBulkRestockTarget('dz')}
                  className={`px-3 py-1.5 rounded-xl font-bold border transition-all ${
                    bulkRestockTarget === 'dz' ? 'bg-emerald-100 border-emerald-300 text-emerald-900' : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  DZ Stock (Sellable)
                </button>
                <button
                  onClick={() => setBulkRestockTarget('eu')}
                  className={`px-3 py-1.5 rounded-xl font-bold border transition-all ${
                    bulkRestockTarget === 'eu' ? 'bg-blue-100 border-blue-300 text-blue-900' : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  EU Stock
                </button>
              </div>

              <div className="flex items-center gap-3">
                <span className="font-bold text-slate-700">Best Before (optional):</span>
                <input
                  type="date"
                  value={bulkRestockBestBefore}
                  onChange={(e) => setBulkRestockBestBefore(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl p-2 font-semibold"
                />
                <span className="text-[11px] text-slate-500">
                  {bulkRestockBestBefore
                    ? `Stamp ${bulkRestockBestBefore} on every SKU you restock below (keeps existing date otherwise).`
                    : 'Leave empty to keep each SKU\'s existing date.'}
                </span>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-xs text-left min-w-[560px]">
                  <thead className="bg-slate-100 font-bold text-slate-600">
                    <tr>
                      <th className="p-2.5">SKU</th>
                      <th className="p-2.5">Product</th>
                      <th className="p-2.5 text-center">Current Stock</th>
                      <th className="p-2.5 text-center">Add Quantity</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(selectedSkuIds.length > 0
                      ? tabItems.filter(item => selectedSkuIds.includes(item.id))
                      : tabItems
                    ).map(item => (
                      <tr key={item.id}>
                        <td className="p-2.5 font-bold">{item.id}</td>
                        <td className="p-2.5">{item.brand ? item.brand + ' - ' : ''}{item.name}</td>
                        <td className="p-2.5 text-center font-bold">
                          {bulkRestockTarget === 'dz' ? item.stock : (item.stock_eu || 0)}
                        </td>
                        <td className="p-2.5 text-center">
                          <input
                            type="number"
                            placeholder="+0"
                            value={bulkRestockQtys[item.id] || ''}
                            onChange={(e) => {
                              const val = parseInt(e.target.value) || 0;
                              setBulkRestockQtys({ ...bulkRestockQtys, [item.id]: val });
                            }}
                            className="w-16 text-center bg-slate-50 border border-slate-200 rounded p-1 text-xs font-bold"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="p-5 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between">
              <button
                onClick={() => setIsBulkRestockOpen(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmBulkRestock}
                className="px-6 py-2 bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs rounded-xl shadow-sm flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Confirm Bulk Restock</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── ADD / EDIT ITEM MODAL ── */}
      {isAddEditModalOpen && editingItem && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-lg w-full max-h-[calc(100dvh-1rem)] sm:max-h-[90vh] overflow-hidden flex flex-col animate-in fade-in zoom-in-95">
            {/* Modal Header */}
            <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between shrink-0">
              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  {editingItem.id ? `Edit SKU — ${editingItem.id}` : 'Add Inventory SKU'}
                </h3>
                <p className="text-[11px] text-slate-500 font-medium">Configure product specs, landed cost, and stock quantities</p>
              </div>

              <div className="flex items-center gap-2">
                {/* Batch Add Mode Toggle Button */}
                <button
                  type="button"
                  onClick={() => setIsBatchMode(!isBatchMode)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                    isBatchMode
                      ? 'bg-purple-700 text-white shadow-sm'
                      : 'bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100'
                  }`}
                  title="Add multiple flavors or variants at once with shared pricing"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{isBatchMode ? 'Batch Mode ON' : 'Multi-Variant Mode'}</span>
                </button>

                <button onClick={() => setIsAddEditModalOpen(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-6 space-y-4 text-xs overflow-y-auto flex-1 min-h-0">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700">SKU Code (Base ID) *</label>
                  <input
                    type="text"
                    value={editingItem.id || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, id: e.target.value })}
                    placeholder="e.g. SUP-8801"
                    className="w-full mt-1 bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700">Brand</label>
                  <input
                    type="text"
                    value={editingItem.brand || ''}
                    onChange={(e) => setEditingItem({ ...editingItem, brand: e.target.value })}
                    placeholder="e.g. Optimum Nutrition"
                    className="w-full mt-1 bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-medium"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700">Product Name *</label>
                <input
                  type="text"
                  value={editingItem.name || ''}
                  onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
                  placeholder="e.g. 100% Whey Gold Standard"
                  className="w-full mt-1 bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold"
                />
              </div>

              {/* Variant / Spec Input: Single Mode vs Multi-Variant Batch Mode */}
              {isBatchMode ? (
                <div className="p-4 bg-purple-50/70 border border-purple-200/80 rounded-2xl space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="font-bold text-purple-950 flex items-center gap-1.5 text-xs">
                      <ListPlus className="w-4 h-4 text-purple-700" />
                      <span>Variants / Flavors List (comma-separated or line by line) *</span>
                    </label>
                    <span className="text-[10px] font-bold text-purple-700 bg-purple-100 px-2 py-0.5 rounded-md">
                      Auto-Generates Sequential SKUs
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    placeholder="e.g. Chocolate, Vanilla, Cookies & Cream&#10;or type one per line"
                    value={batchVariantsText}
                    onChange={(e) => setBatchVariantsText(e.target.value)}
                    className="w-full bg-white border border-purple-300 rounded-xl p-3 text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-purple-600/20"
                  />

                  {/* Batch Live Preview */}
                  {batchVariantsList.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <span className="font-bold text-[11px] text-purple-900 block">
                        Preview: Creating {batchVariantsList.length} SKUs automatically:
                      </span>
                      <div className="max-h-32 overflow-y-auto space-y-1 pr-1">
                        {batchVariantsList.map((vName, idx) => {
                          const skuId = getNextSequentialSkuId(editingItem.id || 'SUP-1001', inventoryItems, idx);
                          return (
                            <div key={idx} className="flex items-center justify-between bg-white border border-purple-200 px-3 py-1.5 rounded-xl text-[11px]">
                              <span className="font-extrabold text-purple-900">{skuId}</span>
                              <span className="font-semibold text-slate-700">
                                {editingItem.brand ? editingItem.brand + ' - ' : ''}{editingItem.name || 'Product'} <span className="font-bold text-purple-800">({vName})</span>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-bold text-slate-700">Variant / Spec (Flavor / Weight)</label>
                    <input
                      ref={variantInputRef}
                      type="text"
                      value={editingItem.variant_spec || ''}
                      onChange={(e) => setEditingItem({ ...editingItem, variant_spec: e.target.value })}
                      placeholder="e.g. Chocolate / 2.27kg"
                      className="w-full mt-1 bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-700">Container Size</label>
                    <input
                      type="text"
                      value={editingItem.size || ''}
                      onChange={(e) => setEditingItem({ ...editingItem, size: e.target.value })}
                      placeholder="e.g. 2.27kg"
                      className="w-full mt-1 bg-slate-50 border border-slate-200 rounded-xl p-2.5"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-700">Price (€)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={editingItem.price_eur || 0}
                    onChange={(e) => setEditingItem({ ...editingItem, price_eur: parseFloat(e.target.value) || 0 })}
                    className="w-full mt-1 bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700">Rate</label>
                  <input
                    type="number"
                    value={editingItem.rate || defaultEurRate}
                    onChange={(e) => setEditingItem({ ...editingItem, rate: parseFloat(e.target.value) || defaultEurRate })}
                    className="w-full mt-1 bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700">Delivery (DA)</label>
                  <input
                    type="number"
                    value={editingItem.delivery_dzd || 0}
                    onChange={(e) => setEditingItem({ ...editingItem, delivery_dzd: parseFloat(e.target.value) || 0 })}
                    className="w-full mt-1 bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-700">Retail Price (DA)</label>
                  <input
                    type="number"
                    value={editingItem.retail_dzd || 0}
                    onChange={(e) => setEditingItem({ ...editingItem, retail_dzd: parseFloat(e.target.value) || 0 })}
                    className="w-full mt-1 bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-extrabold text-emerald-800"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 text-blue-700">EU Stock</label>
                  <input
                    type="number"
                    value={editingItem.stock_eu || 0}
                    onChange={(e) => setEditingItem({ ...editingItem, stock_eu: parseInt(e.target.value) || 0 })}
                    className="w-full mt-1 bg-blue-50 border border-blue-200 rounded-xl p-2.5 font-bold text-blue-900"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 text-emerald-700">DZ Stock</label>
                  <input
                    type="number"
                    value={editingItem.stock || 0}
                    onChange={(e) => setEditingItem({ ...editingItem, stock: parseInt(e.target.value) || 0 })}
                    className="w-full mt-1 bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 font-bold text-emerald-900"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700">Best Before (leave empty if unknown)</label>
                <input
                  type="date"
                  value={editingItem.best_before || ''}
                  onChange={(e) => setEditingItem({ ...editingItem, best_before: e.target.value || null })}
                  className="w-full mt-1 bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-semibold"
                />
                {(() => {
                  const level = getBestBeforeLevel(editingItem.best_before);
                  if (level === 'expired') return <p className="text-[11px] font-bold text-rose-600 mt-1">⚠ This date is in the past</p>;
                  if (level === 'critical') return <p className="text-[11px] font-bold text-amber-600 mt-1">⚠ Expires within 30 days</p>;
                  return null;
                })()}
              </div>
            </div>

            {/* Modal Footer Actions */}
            <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setIsAddEditModalOpen(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl"
              >
                Cancel
              </button>

              <div className="flex items-center gap-2">
                {isBatchMode ? (
                  <button
                    type="button"
                    onClick={handleSaveBatchModal}
                    className="px-6 py-2 bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs rounded-xl shadow-sm flex items-center gap-1.5"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Batch Save ({batchVariantsList.length} SKUs)</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleSaveAndAddNext}
                      className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs rounded-xl shadow-sm flex items-center gap-1.5"
                      title="Save this SKU and keep modal open with pre-filled details to quickly add the next variant/flavor"
                    >
                      <Plus className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Save & Next Variant</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSaveModalItem}
                      className="px-5 py-2 bg-red-700 hover:bg-red-800 text-white font-bold text-xs rounded-xl shadow-sm flex items-center gap-1.5"
                    >
                      <Check className="w-4 h-4" />
                      <span>Save SKU</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
