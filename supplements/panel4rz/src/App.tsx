import GiftPage from './pages/GiftPage';
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { supabase, ensureSupabaseKey, safeSetLocalStorage, getAdminAuthHeaders, clearAdminSession, isAdminAuthError } from './lib/supabase';

// Strip heavy fields from products before caching to stay well under the 5MB localStorage limit.
// nutritionalFacts, benefits, description can be very long strings — we omit them from cache.
// base64 image data:// URLs are replaced with empty strings (actual URLs are kept).
const sanitizeProductsForCache = (prods: Product[]) => {
  return prods.map(p => {
    const imgs: string[] = Array.isArray(p.imageUrl)
      ? p.imageUrl
      : typeof p.imageUrl === 'string' ? [p.imageUrl] : [];
    return {
      ...p,
      nutritionalFacts: '',
      benefits: '',
      description: '',
      imageUrl: imgs.map((img: string) => (img && img.length > 500 && img.startsWith('data:') ? '' : img))
    };
  });
};
import type { 
  TabType, 
  InventoryItem, 
  Product, 
  Order, 
  PreOrder, 
  PreOrderItem, 
  Expense, 
  Customer, 
  AppSettings,
  Category,
  SubCategory,
  PromoCode,
  DeliveryPrice,
  BundleConfig,
  Note,
  Popup,
  WholesaleProduct,
  WholesaleConfigInfo
} from './types';
import { Lock, Mail, ShieldCheck, ArrowRight, Bell, Search, X, Package, Users, RefreshCw, Wallet, Menu, LayoutDashboard, Boxes, ShoppingBag, ShoppingCart, Calculator, MoreHorizontal, LogOut, Globe, ExternalLink } from 'lucide-react';

// Layout
import { Sidebar } from './components/Sidebar';
import { BudgetModal } from './components/BudgetModal';

// Pages
import { DashboardPage } from './pages/DashboardPage';
import { InventoryPage } from './pages/InventoryPage';
import { ProductsPage } from './pages/ProductsPage';
import { CategoriesPage } from './pages/CategoriesPage';
import { PromoCodesPage } from './pages/PromoCodesPage';
import { BundlePage } from './pages/BundlePage';
import { DeliveryPricesPage } from './pages/DeliveryPricesPage';
import { OrdersPage, getDerivedPaymentStatus, getSourceType } from './pages/OrdersPage';
import { PreordersPage } from './pages/PreordersPage';
import { PosPage } from './pages/PosPage';
import { UnpaidOrdersPage } from './pages/UnpaidOrdersPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { CustomersPage } from './pages/CustomersPage';
    import { SettingsPage } from './pages/SettingsPage';
    import LogsPage from './pages/LogsPage';
    import NotesPage from './pages/NotesPage';
    import PopupsPage from './pages/PopupsPage';
    import { WholesalePage } from './pages/WholesalePage';

export default function App() {
  const [activeTab, setActiveTab] = useState<TabType>('dashboard');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // ── Notification bell + global search + Budget modal ──
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [isBudgetModalOpen, setIsBudgetModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Global keyboard shortcut: '/' opens search, Escape closes
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === '/' && !searchOpen && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        setSearchOpen(true);
      }
      if (e.key === 'Escape') { setSearchOpen(false); setNotifOpen(false); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [searchOpen]);

  // Click outside to close notification dropdown
  useEffect(() => {
    if (!notifOpen) return;
    const handler = (e: MouseEvent) => { if (!(e.target as Element).closest('[data-notif]')) setNotifOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [notifOpen]);


  // ── AUTHENTICATION STATE ──
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [isSessionChecking, setIsSessionChecking] = useState<boolean>(true);
  const [adminEmail, setAdminEmail] = useState<string>('admin@bybens.com');
  const [loginEmailInput, setLoginEmailInput] = useState('');
  const [loginPasswordInput, setLoginPasswordInput] = useState('');
  const [isAuthSubmitting, setIsAuthSubmitting] = useState(false);
  const [authErrorMsg, setAuthErrorMsg] = useState('');

  // On mount: check for a live Supabase session (async only, no sync callbacks)
  useEffect(() => {
    const hasSessionFlag = localStorage.getItem('bb_admin_auth') === '1';
    const hasToken = Boolean(localStorage.getItem('bb_admin_token'));
    if (hasSessionFlag && hasToken) {
      setIsAuthenticated(true);
      setAdminEmail(localStorage.getItem('bb_admin_name') || 'admin@bybens.com');
      setIsSessionChecking(false);
    } else {
      if (hasSessionFlag) clearAdminSession();
      supabase.auth.getSession().then(({ data: { session } }) => {
        if (session?.user) {
          safeSetLocalStorage('bb_admin_auth', '1');
          setAdminEmail(session.user.email || 'admin@bybens.com');
          if (session.access_token) safeSetLocalStorage('bb_admin_token', session.access_token);
          setIsAuthenticated(true);
        }
        setIsSessionChecking(false);
      }).catch(() => {
        setIsSessionChecking(false);
      });
    }
  }, []);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!loginEmailInput.trim() || !loginPasswordInput.trim()) {
      setAuthErrorMsg('Please enter email and password');
      return;
    }
    setIsAuthSubmitting(true);
    setAuthErrorMsg('');
    try {
      const res = await fetch('/api/admin-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmailInput.trim(), password: loginPasswordInput.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setIsAuthenticated(true);
        safeSetLocalStorage('bb_admin_auth', '1');
        safeSetLocalStorage('bb_admin_name', data.user?.email || loginEmailInput.trim());
        if (data.access_token) {
          safeSetLocalStorage('bb_admin_token', data.access_token);
        }
        setAdminEmail(data.user?.email || loginEmailInput.trim());
        showToast('✓ Welcome back, Admin!');
      } else {
        const msg = data.error || 'Invalid email or password';
        setAuthErrorMsg(msg);
      }
    } catch {
      setAuthErrorMsg('Connection error. Please try again.');
    }
    setIsAuthSubmitting(false);
  };

  const handleLogout = async () => {
    try { await supabase.auth.signOut(); } catch {}
    clearAdminSession();
    setIsAuthenticated(false);
    setAdminEmail('admin@bybens.com');
    showToast('Signed out successfully', 'info');
  };

  // App Data States
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const inventoryItemsRef = useRef<InventoryItem[]>([]);
  useEffect(() => { inventoryItemsRef.current = inventoryItems; }, [inventoryItems]);
  const [products, setProducts] = useState<Product[]>([]);
  // Always-current ref so sync callbacks are never stale
  const productsRef = useRef<Product[]>([]);
  useEffect(() => { productsRef.current = products; }, [products]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [subCategories, setSubCategories] = useState<SubCategory[]>([]);
  const [deliveryPrices, setDeliveryPrices] = useState<DeliveryPrice[]>([]);
  const [promoCodes, setPromoCodes] = useState<PromoCode[]>([]);
  const [bundleConfig, setBundleConfig] = useState<BundleConfig | null>(null);
  const [giftConfig, setGiftConfig] = useState<any | null>(null);
  const [note, setNote] = useState<Note>({ id: 'main', content: '' });
  const [popups, setPopups] = useState<Popup[]>([]);
  const [wholesaleProducts, setWholesaleProducts] = useState<WholesaleProduct[]>([]);
  const [wholesaleConfig, setWholesaleConfig] = useState<WholesaleConfigInfo>({
    linkKey: '',
    hasPassword: false,
    sessionVersion: 0,
  });
  const [orders, setOrders] = useState<Order[]>([]);
  const [preorders, setPreorders] = useState<PreOrder[]>([]);
  const [preorderItems, setPreorderItems] = useState<PreOrderItem[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [settings, setSettings] = useState<AppSettings>({
    budget_dzd: '0',
    budget_eur: '0',
    budget_rate: '280'
  });

  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  const latestOrdersRef = useRef<Order[]>([]);

  // keep a live mirror so the incremental sync can compute its watermark without re-subscribing
  useEffect(() => {
    latestOrdersRef.current = orders;
  }, [orders]);

  const [isLoading, setIsLoading] = useState(true);
  const [lastSyncAt, setLastSyncAt] = useState<number>(Date.now());
  const [toasts, setToasts] = useState<Array<{ id: string; message: string; type: 'success' | 'error' | 'info' }>>([]);

  const eurRate = parseFloat(settings.budget_rate) || 280;

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    const id = String(Date.now());
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4000);
  };

  const dismissToast = (id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  // Helper to standardise database payload for InventoryItems
  const toDbInventoryPayload = (item: Partial<InventoryItem>) => ({
    id: String(item.id || '').trim(),
    type: item.type || 'supplement',
    brand: item.brand || '',
    name: item.name || '',
    variant_spec: item.variant_spec || null,
    size: item.size || null,
    price_eur: Number(item.price_eur) || 0,
    rate: Number(item.rate) || 280,
    delivery_dzd: Number(item.delivery_dzd) || 0,
    retail_dzd: Number(item.retail_dzd) || 0,
    stock: Number(item.stock) || 0,
    stock_eu: Number(item.stock_eu) || 0,
    is_archived: Boolean(item.is_archived),
    best_before: item.best_before || null
  });

  // Upsert inventory rows, tolerating environments where optional columns
  // (`is_archived`, `best_before`) have not been migrated yet. Without this
  // fallback the whole upsert (single AND bulk) 400s and nothing persists.
  const upsertInventoryRows = async (rows: any | any[]) => {
    let res: any = await supabase.from('inventory_items').upsert(rows, { onConflict: 'id' });
    let msg = res?.error?.message;
    for (let attempt = 0; attempt < 2 && msg && /is_archived|best_before/i.test(msg); attempt++) {
      const strip = (r: any) => {
        const copy = { ...r };
        if (/is_archived/i.test(msg)) delete copy.is_archived;
        if (/best_before/i.test(msg)) delete copy.best_before;
        return copy;
      };
      res = await supabase
        .from('inventory_items')
        .upsert(Array.isArray(rows) ? rows.map(strip) : strip(rows), { onConflict: 'id' });
      msg = res?.error?.message;
    }
    return res;
  };

  // ── LOAD ALL DATA ──
  const refreshAllData = async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setIsLoading(true);
    try {
      await ensureSupabaseKey();

      let adminData: any = null;
      let adminAuthFailed = false;
      try {
        const adRes = await fetch('/api/admin-data', { headers: getAdminAuthHeaders() });
        if (isAdminAuthError(adRes.status)) {
          clearAdminSession();
          setIsAuthenticated(false);
          adminAuthFailed = true;
        } else if (adRes.ok) {
          const parsed = await adRes.json();
          if (parsed && parsed.success) adminData = parsed;
        }
      } catch (e) {}

      // If /api/admin-data failed or returned no success, execute client fallback queries concurrently in parallel!
      if (!adminAuthFailed && (!adminData || !adminData.success)) {
        const [
          invRes,
          catRes,
          subRes,
          prodRes,
          ordersRes,
          preRes,
          preItemsRes,
          expRes,
          custRes
        ] = await Promise.all([
          supabase.from('inventory_items').select('*').order('created_at', { ascending: false }),
          supabase.from('categories').select('*').order('created_at', { ascending: true }),
          supabase.from('sub_categories').select('*'),
          supabase.from('products').select('*'),
          supabase.from('orders').select('*').order('created_at', { ascending: false }),
          supabase.from('pre_orders').select('*').order('date', { ascending: false }),
          supabase.from('pre_order_items').select('*'),
          supabase.from('expenses').select('*').order('date', { ascending: false }),
          supabase.from('customers').select('*')
        ]);

        adminData = {
          success: true,
          inventoryItems: invRes.data || [],
          categories: catRes.data || [],
          subCategories: subRes.data || [],
          products: prodRes.data || [],
          orders: ordersRes.data || [],
          preOrders: preRes.data || [],
          preOrderItems: preItemsRes.data || [],
          expenses: expRes.data || [],
          customers: custRes.data || []
        };
      }

      // 1. Process Inventory Items with Smart Timestamp-based Cache Merging
      const cloudInv: InventoryItem[] = Array.isArray(adminData.inventoryItems) ? adminData.inventoryItems : [];

      let localInv: InventoryItem[] = [];
      try {
        localInv = JSON.parse(localStorage.getItem('bb_inventory_items') || '[]');
      } catch(e) {}

      let localEuMap: Record<string, number> = {};
      try {
        localEuMap = JSON.parse(localStorage.getItem('bb_inventory_stock_eu_map') || '{}');
      } catch(e) {}

      localInv.forEach(item => {
        if (item.id && item.stock_eu !== undefined && item.stock_eu !== null) {
          localEuMap[item.id] = Number(item.stock_eu) || 0;
        }
      });

      const localInvMap = new Map<string, InventoryItem>();
      localInv.forEach(item => {
        if (item.id) localInvMap.set(item.id, item);
      });

      const mergedInvMap = new Map<string, InventoryItem>();

      cloudInv.forEach(cloudItem => {
        if (!cloudItem.id) return;
        // CLOUD IS AUTHORITATIVE FOR STOCK. `_lastUpdated` is a client-only marker
        // (never persisted — toDbInventoryPayload strips it), so the old
        // local-timestamp comparison always made stale local rows win, hiding
        // storefront order deductions and reverting them on the next save.
        const cloudStock = Number(cloudItem.stock) || 0;
        const hasCloudEu = cloudItem.stock_eu !== undefined && cloudItem.stock_eu !== null;
        const cloudStockEu = hasCloudEu ? (Number(cloudItem.stock_eu) || 0) : (localEuMap[cloudItem.id] ?? 0);

        mergedInvMap.set(cloudItem.id, {
          ...cloudItem,
          stock: cloudStock,
          stock_eu: cloudStockEu
        });
        // Consumed — whatever remains in localInvMap exists only locally.
        localInvMap.delete(cloudItem.id);
      });

      localInvMap.forEach(item => {
        mergedInvMap.set(item.id, item);
      });

      const finalInv = Array.from(mergedInvMap.values());
      setInventoryItems(finalInv);
      inventoryItemsRef.current = finalInv;
      safeSetLocalStorage('bb_inventory_items', JSON.stringify(finalInv));
      safeSetLocalStorage('bb_inventory_stock_eu_map', JSON.stringify(localEuMap));

      // 2. Fetch Categories & Sub-Categories
      const catData: any[] = Array.isArray(adminData.categories) ? adminData.categories : [];
      setCategories(catData.map((c: any) => ({ id: String(c.id), name: c.name })));

      const subData: any[] = Array.isArray(adminData.subCategories) ? adminData.subCategories : [];
      setSubCategories(subData.map((s: any) => ({
        id: String(s.id),
        name: s.name,
        categoryIds: (s.category_ids || '').split(',').filter(Boolean)
      })));

      // 3. Fetch Products
      const prodData: any[] = Array.isArray(adminData.products) ? adminData.products : [];

      const cloudProds: Product[] = prodData.map((p: any) => ({
        id: String(p.id),
        name: p.name,
        brand: p.brand || '',
        categoryIds: (p.category_ids || '').split(',').filter(Boolean),
        subCategoryIds: (p.sub_category_ids || '').split(',').filter(Boolean),
        description: p.description || '',
        nutritionalFacts: p.nutritional_facts || '',
        benefits: p.benefits || '',
        imageUrl: Array.isArray(p.image_url) ? p.image_url : (p.image_url ? [p.image_url] : []),
        variants: p.variants || [],
        flavors: (p.flavors || []).map((f: any) => typeof f === 'object' && f !== null ? (f.name || '') : String(f)).filter(Boolean),
        flavorImages: (p.flavors || []).reduce((acc: Record<string, string>, f: any) => {
          if (f && typeof f === 'object' && f.name && f.image) acc[f.name] = f.image;
          return acc;
        }, {}),
        stock: Number(p.stock) || 0,
        discount: Number(p.discount) || 0,
        status: p.status || 'active',
        hidden: p.hidden === true || p.hidden === 'true',
        allowPromo: p.allow_promo === true || p.allow_promo === 'true',
        promoCodeIds: (p.promo_code_ids || '').split(',').filter(Boolean),
        bundleItems: p.bundle_items || []
      }));

      let localProds: Product[] = [];
      try {
        localProds = JSON.parse(localStorage.getItem('bb_products_cache') || '[]');
      } catch(e) {}

      const mergedProdMap = new Map<string, Product>();
      localProds.forEach(p => { if (p.id) mergedProdMap.set(p.id, p); });
      cloudProds.forEach(p => { if (p.id) mergedProdMap.set(p.id, p); });

      const finalProds = Array.from(mergedProdMap.values());
      setProducts(finalProds);
      safeSetLocalStorage('bb_products_cache', JSON.stringify(sanitizeProductsForCache(finalProds)));

      // 4. Fetch Orders
      const rawOrders: any[] = Array.isArray(adminData.orders) ? adminData.orders : [];

      setOrders(rawOrders);
      rawOrders.forEach((o: any) => {
        if (knownOrderIdsRef && knownOrderIdsRef.current) {
          knownOrderIdsRef.current.add(o.id);
        }
      });

      // 5. Fetch Pre-Orders & Pre-Order Items
      const cloudPreorders: any[] = Array.isArray(adminData.preOrders) ? adminData.preOrders : [];

      let localPreorders: PreOrder[] = [];
      try {
        localPreorders = JSON.parse(localStorage.getItem('bb_preorders_cache') || '[]');
      } catch(e) {}

      const mergedPreMap = new Map<string, PreOrder>();
      localPreorders.forEach(p => { if (p.id) mergedPreMap.set(p.id, p); });
      cloudPreorders.forEach(p => { if (p.id) mergedPreMap.set(p.id, p); });

      const finalPreorders = Array.from(mergedPreMap.values());
      setPreorders(finalPreorders);
      safeSetLocalStorage('bb_preorders_cache', JSON.stringify(finalPreorders));

      const cloudPreItems: any[] = Array.isArray(adminData.preOrderItems) ? adminData.preOrderItems : [];

      let localPreItems: PreOrderItem[] = [];
      try {
        localPreItems = JSON.parse(localStorage.getItem('bb_preorder_items_cache') || '[]');
      } catch(e) {}

      const mergedPreItemMap = new Map<string, any>();
      localPreItems.forEach(i => { if (i && i.id) mergedPreItemMap.set(i.id, i); });
      cloudPreItems.forEach(i => {
        if (!i || !i.id) return;
        const local: any = mergedPreItemMap.get(i.id);
        // Cloud is authoritative for money + fulfillment. Local only fills gaps
        // left by rows written before pre_order_items.unit_price was persisted.
        const cloudPrice = Number(i.unit_price) || Number(i.price) || 0;
        const uPrice = cloudPrice || Number(local?.unit_price || local?.price) || 0;
        const fulfilledQty = Math.max(0, Number(i.fulfilled_qty) || 0);
        const fulfilledValue = Math.max(0, Number(i.fulfilled_value) || 0);
        mergedPreItemMap.set(i.id, {
          ...i,
          unit_price: uPrice,
          price: uPrice,
          fulfilled_qty: fulfilledQty,
          fulfilled_value: fulfilledValue
        });
      });

      const finalPreItems = Array.from(mergedPreItemMap.values()).map(item => {
        if (!item.unit_price && !item.price) {
          const invMatch = finalInv.find(inv => inv.id === item.product_id || inv.sku === item.product_id || inv.name === item.product_name);
          const priceVal = invMatch ? (Number(invMatch.retail_dzd) || 0) : 0;
          return { ...item, unit_price: priceVal, price: priceVal };
        }
        return item;
      });

      setPreorderItems(finalPreItems);
      safeSetLocalStorage('bb_preorder_items_cache', JSON.stringify(finalPreItems));

      // 6. Fetch Expenses
      const rawExpenses: any[] = Array.isArray(adminData.expenses) ? adminData.expenses : [];
      setExpenses(rawExpenses);

      // 7. Fetch Customers & Extract Profiles
      const rawCusts: any[] = Array.isArray(adminData.customers) ? adminData.customers : [];

      const cloudCusts: Customer[] = rawCusts.map((c: any) => ({
        id: String(c.id),
        name: c.name || `${c.first_name || ''} ${c.last_name || ''}`.trim() || 'Customer',
        phone: c.phone || '',
        wilaya: c.wilaya || '',
        commune: c.commune || '',
        group: c.group_type || c.group || 'public'
      }));

      const orderCusts: Customer[] = rawOrders.filter((o: any) => o.phone || o.first_name || o.firstName).map((o: any) => {
        const p = o.phone || '';
        const name = `${o.first_name || o.firstName || ''} ${o.last_name || o.lastName || ''}`.trim() || 'Customer';
        return {
          id: p ? `cust_${p}` : String(o.id),
          name,
          phone: p,
          wilaya: o.wilaya || '',
          commune: o.commune || '',
          group: o.group_type || o.group || 'public'
        };
      });

      const preCusts: Customer[] = finalPreorders.filter((po: any) => po.customer_phone || po.phone || po.customer_name).map((po: any) => {
        const p = po.phone || '';
        return {
          id: p ? `cust_${p}` : String(po.id),
          name: po.customer_name || 'Pre-Order Customer',
          phone: p,
          wilaya: po.wilaya || '',
          commune: '',
          group: po.group_type || po.group || 'private'
        };
      });

      let localCusts: Customer[] = [];
      try {
        localCusts = JSON.parse(localStorage.getItem('bb_customers_cache') || '[]');
      } catch(e) {}

      const mergeCustomer = (existing: Customer, incoming: Customer): Customer => {
        return {
          ...existing,
          ...incoming,
          id: incoming.id || existing.id,
          name: incoming.name && incoming.name !== 'Customer' ? incoming.name : existing.name,
          phone: incoming.phone || existing.phone,
          wilaya: incoming.wilaya || existing.wilaya,
          commune: incoming.commune || existing.commune,
          group: incoming.group || existing.group
        };
      };

      const mergedCustList: Customer[] = [];
      
      const processCustomer = (c: Customer) => {
        const n = (c.name || '').toLowerCase().trim();
        const hasValidName = n && n !== 'customer' && n !== 'client' && n !== 'unknown';
        const phone = c.phone?.trim();

        const existingIdx = mergedCustList.findIndex(existing => {
          if (phone && existing.phone?.trim() === phone) return true;
          if (hasValidName && (existing.name || '').toLowerCase().trim() === n) return true;
          if (existing.id === c.id) return true;
          return false;
        });

        if (existingIdx >= 0) {
          mergedCustList[existingIdx] = mergeCustomer(mergedCustList[existingIdx], c);
        } else {
          mergedCustList.push(c);
        }
      };

      orderCusts.forEach(processCustomer);
      preCusts.forEach(processCustomer);
      localCusts.forEach(processCustomer);
      cloudCusts.forEach(processCustomer);

      setCustomers(mergedCustList);
      safeSetLocalStorage('bb_customers_cache', JSON.stringify(mergedCustList));

      // 8. Fetch Settings & Hidden Wilayas
      let rawSettings: any[] = [];
      if (adminData && Array.isArray(adminData.settings)) {
        rawSettings = adminData.settings;
      } else {
        const setRes = await supabase.from('settings').select('*');
        rawSettings = setRes.data || [];
      }

      let hiddenWilayasList: string[] = [];
      if (rawSettings.length > 0) {
        const setMap: any = {};
        rawSettings.forEach((s: any) => setMap[s.key] = s.value);
        setSettings({
          budget_dzd: setMap.budget_dzd || '0',
          budget_eur: setMap.budget_eur || '0',
          budget_rate: setMap.budget_rate || '280',
          home_new_arrivals_ids: typeof setMap.home_new_arrivals_ids === 'string'
            ? setMap.home_new_arrivals_ids
            : (setMap.home_new_arrivals_ids ? JSON.stringify(setMap.home_new_arrivals_ids) : '')
        });

        try {
          if (setMap.hidden_wilayas) {
            hiddenWilayasList = JSON.parse(setMap.hidden_wilayas);
          }
        } catch(e) {}
      }

      // 9. Fetch Delivery Prices & Merge Master 69 Wilayas
      let rawCloudDps: any[] = [];
      if (adminData && Array.isArray(adminData.deliveryPrices)) {
        rawCloudDps = adminData.deliveryPrices;
      } else {
        const dpRes = await supabase.from('delivery_prices').select('*').order('wilaya', { ascending: true });
        rawCloudDps = dpRes.data || [];
      }

      const dpMap = new Map<string, DeliveryPrice>();

      rawCloudDps.forEach((d: any) => {
        const wName = d.wilaya || '';
        const isHidden = Boolean(d.is_hidden) || hiddenWilayasList.includes(wName) || hiddenWilayasList.includes(String(d.id));
        dpMap.set(wName.toLowerCase(), {
          id: d.id,
          wilaya: wName,
          home_price: Number(d.home_price !== undefined ? d.home_price : (d.homePrice || 0)),
          office_price: Number(d.office_price !== undefined ? d.office_price : (d.officePrice || 0)),
          is_hidden: isHidden
        });
      });

      const MASTER_WILAYAS: Record<string, string> = {
        "01": "Adrar", "02": "Chlef", "03": "Laghouat", "04": "Oum El Bouaghi", "05": "Batna",
        "06": "Béjaïa", "07": "Biskra", "08": "Béchar", "09": "Blida", "10": "Bouira",
        "11": "Tamanrasset", "12": "Tébessa", "13": "Tlemcen", "14": "Tiaret", "15": "Tizi Ouzou",
        "16": "Alger", "17": "Djelfa", "18": "Jijel", "19": "Sétif", "20": "Saïda",
        "21": "Skikda", "22": "Sidi Bel Abbès", "23": "Annaba", "24": "Guelma", "25": "Constantine",
        "26": "Médéa", "27": "Mostaganem", "28": "M'Sila", "29": "Mascara", "30": "Ouargla",
        "31": "Oran", "32": "El Bayadh", "33": "Illizi", "34": "Bordj Bou Arréridj", "35": "Boumerdès",
        "36": "El Tarf", "37": "Tindouf", "38": "Tissemsilt", "39": "El Oued", "40": "Khenchela",
        "41": "Souk Ahras", "42": "Tipaza", "43": "Mila", "44": "Aïn Defla", "45": "Naâma",
        "46": "Aïn Témouchent", "47": "Ghardaïa", "48": "Relizane", "49": "Timimoun", "50": "Bordj Badji Mokhtar",
        "51": "Ouled Djellal", "52": "Béni Abbès", "53": "In Salah", "54": "In Guezzam", "55": "Touggourt",
        "56": "Djanet", "57": "El M'Ghair", "58": "El Meniaa", "59": "Aflou", "60": "El Abiodh Sidi Cheikh",
        "61": "El Aricha", "62": "El Kantara", "63": "Barika", "64": "Bou Saada", "65": "Bir El Ater",
        "66": "Ksar El Boukhari", "67": "Ksar Chellala", "68": "Ain Oussara", "69": "Messaad"
      };

      Object.entries(MASTER_WILAYAS).forEach(([code, name]) => {
        const fullWilayaLabel = `${code} - ${name}`;
        const key = fullWilayaLabel.toLowerCase();
        const hasCodeMatch = Array.from(dpMap.keys()).some(k => k.startsWith(code.toLowerCase() + " ") || k.startsWith(code.toLowerCase() + "-"));
        if (!hasCodeMatch && !dpMap.has(key)) {
          const isHidden = hiddenWilayasList.includes(fullWilayaLabel) || hiddenWilayasList.includes(code) || hiddenWilayasList.includes(name);
          dpMap.set(key, {
            id: `dp_${code}`,
            wilaya: fullWilayaLabel,
            home_price: 600,
            office_price: 400,
            is_hidden: isHidden
          });
        }
      });

      setDeliveryPrices(Array.from(dpMap.values()));

      // 10. Fetch Promo Codes
      let rawPromos: any[] = [];
      if (adminData && Array.isArray(adminData.promoCodes)) {
        rawPromos = adminData.promoCodes;
      } else {
        const promoRes = await supabase.from('promo_codes').select('*').order('created_at', { ascending: false });
        rawPromos = promoRes.data || [];
      }

      setPromoCodes(rawPromos.map((p: any) => ({
        id: String(p.id),
        code: p.code || '',
        type: p.type || 'percent',
        value: Number(p.value !== undefined ? p.value : 0),
        minOrder: Number(p.min_order !== undefined ? p.min_order : (p.minOrder || 0)),
        maxUses: p.max_uses !== undefined && p.max_uses !== null ? Number(p.max_uses) : (p.maxUses || null),
        uses: Number(p.uses || 0),
        expiry: p.expiry || '',
        status: p.status || 'active',
        applyToAll: p.apply_to_all === true || p.applyToAll === true
      })));

      // 10b. Private wholesale catalogue + access settings (dedicated admin route,
      // never exposed through the public initial-data payload).
      try {
        const wRes = await fetch('/api/config?wholesale=admin', {
          headers: getAdminAuthHeaders(),
          cache: 'no-store',
        });
        if (isAdminAuthError(wRes.status)) {
          clearAdminSession();
          setIsAuthenticated(false);
        } else if (wRes.ok) {
          const wData = await wRes.json();
          if (wData && wData.success) {
            setWholesaleProducts((wData.products || []).map((p: any) => {
              const imageUrls = Array.isArray(p.imageUrls)
                ? p.imageUrls.filter(Boolean)
                : (p.imageUrl ? [String(p.imageUrl)] : []);
              return {
                id: String(p.id),
                name: String(p.name || ''),
                description: String(p.description || ''),
                price: Number(p.price || 0),
                image_url: String(p.imageUrl || imageUrls[0] || ''),
                image_urls: imageUrls,
                active: p.active !== false,
                sort_order: Number(p.sortOrder || 0),
                created_at: p.created_at,
              };
            }));
            setWholesaleConfig({
              linkKey: String((wData.config && wData.config.linkKey) || ''),
              hasPassword: Boolean(wData.config && wData.config.hasPassword),
              sessionVersion: Number((wData.config && wData.config.sessionVersion) || 0),
            });
          }
        }
      } catch (e) {
        console.warn('[wholesale] Could not load catalogue settings', e);
      }

      // 11. Fetch Bundle Configuration
      let rawBundle: any = null;
      if (adminData && adminData.bundle) {
        rawBundle = Array.isArray(adminData.bundle) ? adminData.bundle[0] : adminData.bundle;
      } else {
        const bundleRes = await supabase.from('bundle').select('*').limit(1);
        if (bundleRes.data && bundleRes.data.length > 0) rawBundle = bundleRes.data[0];
      }

        if (rawBundle) {
          setBundleConfig({
            id: rawBundle.id,
            bundleId: rawBundle.bundle_id || '',
            titleEn: rawBundle.title_en || '',
            titleFr: rawBundle.title_fr || '',
            titleAr: rawBundle.title_ar || '',
            descriptionEn: rawBundle.description_en || '',
            descriptionFr: rawBundle.description_fr || '',
            descriptionAr: rawBundle.description_ar || ''
          });
        }

        // 12. Fetch Gift Configuration
        let rawGiftConfig: any = null;
        if (adminData && adminData.giftConfig) {
          rawGiftConfig = Array.isArray(adminData.giftConfig) ? adminData.giftConfig[0] : adminData.giftConfig;
        } else {
          const giftRes = await supabase.from('gift_config').select('*').limit(1);
          if (giftRes.data && giftRes.data.length > 0) rawGiftConfig = giftRes.data[0];
        }
        if (rawGiftConfig) {
          setGiftConfig(rawGiftConfig);
        }

        // 13. Fetch Shared Notes
        let rawNote: any = null;
        if (adminData && adminData.notes) {
          rawNote = Array.isArray(adminData.notes) ? adminData.notes[0] : adminData.notes;
        } else {
          const noteRes = await supabase.from('notes').select('*').limit(1);
          if (noteRes.data && noteRes.data.length > 0) rawNote = noteRes.data[0];
        }
        if (rawNote && rawNote.id) {
          setNote({
            id: rawNote.id || 'main',
            content: rawNote.content || '',
            updated_at: rawNote.updated_at,
            updated_by: rawNote.updated_by ?? null,
          });
        }

        // 14. Fetch Popups
        let rawPopups: any[] = [];
        if (adminData && Array.isArray(adminData.popups)) {
          rawPopups = adminData.popups;
        } else {
          const { data: pData } = await supabase
            .from('popups')
            .select('*')
            .order('priority', { ascending: false })
            .order('created_at', { ascending: false });
          if (pData) rawPopups = pData;
        }
        setPopups((Array.isArray(rawPopups) ? rawPopups : []).map((p: any) => ({
          id: String(p.id || ''),
          enabled: p.enabled === true || p.enabled === 'true',
          title_en: p.title_en || '',
          title_fr: p.title_fr || '',
          title_ar: p.title_ar || '',
          body_en: p.body_en || '',
          body_fr: p.body_fr || '',
          body_ar: p.body_ar || '',
          image_url: p.image_url || '',
          cta_text_en: p.cta_text_en || '',
          cta_text_fr: p.cta_text_fr || '',
          cta_text_ar: p.cta_text_ar || '',
          cta_url: p.cta_url || '',
          display_pages: p.display_pages || 'all',
          dismiss_mode: (p.dismiss_mode === '7_days' || p.dismiss_mode === 'until_closed') ? p.dismiss_mode : 'session',
          priority: Number(p.priority) || 0,
          start_at: p.start_at || null,
          end_at: p.end_at || null,
          created_at: p.created_at || undefined,
          updated_at: p.updated_at || undefined,
        })).filter((p: Popup) => p.id));
} catch (e: any) {
      console.warn("Data refresh notice:", e);
    }
    if (!opts?.silent) setIsLoading(false);
    setLastSyncAt(Date.now());
  };

  const playNewOrderSound = useCallback(() => {
    try {
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.45);
    } catch(e) {}
  }, []);

  // ── LEAN STOCK REFRESH (new-order triggered) ──
  // Fetches ONLY stock columns, ONLY when a genuinely new order arrives, and is
  // throttled so bursts of orders coalesce into a single pair of small GETs.
  const stockRefreshAtRef = useRef(0);
  const stockRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Indirection so the throttled trailing timeout always calls the latest closure.
  const refreshStockQuietlyRef = useRef<() => Promise<void>>(async () => {});
  const refreshStockQuietly = useCallback(async () => {
    const now = Date.now();
    const wait = 10000 - (now - stockRefreshAtRef.current);
    if (wait > 0) {
      // Coalesce: schedule one trailing refresh, never a storm of them.
      if (!stockRefreshTimerRef.current) {
        stockRefreshTimerRef.current = setTimeout(() => {
          stockRefreshTimerRef.current = null;
          void refreshStockQuietlyRef.current();
        }, wait);
      }
      return;
    }
    stockRefreshAtRef.current = now;
    try {
      const [invRes, prodRes] = await Promise.all([
        supabase.from('inventory_items').select('id,stock'),
        supabase.from('products').select('id,stock,variants')
      ]);

      if (!invRes.error && Array.isArray(invRes.data)) {
        const stockMap = new Map<string, number>(
          invRes.data.map((r: any) => [String(r.id), Number(r.stock) || 0])
        );
        const prevInv = inventoryItemsRef.current;
        const nextInv = prevInv.map(it => {
          const s = stockMap.get(String(it.id));
          // Cloud stock wins; drop the stale client-only _lastUpdated marker.
          return s !== undefined && s !== Number(it.stock) ? { ...it, stock: s, _lastUpdated: undefined } : it;
        });
        setInventoryItems(nextInv);
        inventoryItemsRef.current = nextInv;
        safeSetLocalStorage('bb_inventory_items', JSON.stringify(nextInv));
      }

      if (!prodRes.error && Array.isArray(prodRes.data)) {
        const prodMap = new Map<string, any>(
          prodRes.data.map((r: any) => [String(r.id), r])
        );
        const prevProds = productsRef.current;
        let prodsChanged = false;
        const nextProds = prevProds.map(p => {
          const r = prodMap.get(String(p.id));
          if (!r) return p;
          const newStock = Number(r.stock) || 0;
          const newVariants = Array.isArray(r.variants) ? r.variants : [];
          if (newStock === p.stock && JSON.stringify(newVariants) === JSON.stringify(p.variants || [])) return p;
          prodsChanged = true;
          return { ...p, stock: newStock, variants: newVariants };
        });
        if (prodsChanged) {
          setProducts(nextProds);
          productsRef.current = nextProds;
          safeSetLocalStorage('bb_products_cache', JSON.stringify(sanitizeProductsForCache(nextProds)));
        }
      }
    } catch (e) {
      console.warn('Quiet stock refresh failed:', e);
    }
  }, []);
  useEffect(() => { refreshStockQuietlyRef.current = refreshStockQuietly; }, [refreshStockQuietly]);

  const syncNewOrders = useCallback(async () => {
    try {
      // Incremental sync: only fetch orders newer than what we already have,
      // so DB/bandwidth usage is ~0 when nothing new arrived.
      const current = latestOrdersRef.current;
      let sinceMs = 0;
      for (let i = 0; i < current.length; i++) {
        const ms = new Date((current[i] as any).created_at || 0).getTime();
        if (ms > sinceMs) sinceMs = ms;
      }
      const url = sinceMs
        ? `/api/admin-orders-sync?since=${encodeURIComponent(new Date(sinceMs).toISOString())}`
        : '/api/admin-orders-sync';
      const res = await fetch(url, { headers: getAdminAuthHeaders() });
      if (isAdminAuthError(res.status)) {
        clearAdminSession();
        setIsAuthenticated(false);
        return;
      }
      if (!res.ok) return;
      const data = await res.json();

      // 1. Keep settings (DZD/EUR Budget & Exchange Rate) in sync continuously
      const rawSettings = data && Array.isArray(data.settings) ? data.settings : [];
      if (rawSettings.length > 0) {
        const setMap: any = {};
        rawSettings.forEach((s: any) => setMap[s.key] = s.value);
        setSettings(prev => ({
          ...prev,
          budget_dzd: setMap.budget_dzd !== undefined ? setMap.budget_dzd : prev.budget_dzd,
          budget_eur: setMap.budget_eur !== undefined ? setMap.budget_eur : prev.budget_eur,
          budget_rate: setMap.budget_rate !== undefined ? setMap.budget_rate : prev.budget_rate,
          home_new_arrivals_ids: setMap.home_new_arrivals_ids !== undefined
            ? (typeof setMap.home_new_arrivals_ids === 'string'
                ? setMap.home_new_arrivals_ids
                : JSON.stringify(setMap.home_new_arrivals_ids))
            : prev.home_new_arrivals_ids,
        }));
      }

      // 2. Merge new/recent orders into state (never nukes the full list)
      const orders = data && Array.isArray(data.orders) ? data.orders : [];
      if (orders.length > 0) {
        let hasNew = false;
        let newestOrderName = '';

        orders.forEach((o: any) => {
          if (!knownOrderIdsRef.current.has(o.id)) {
            hasNew = true;
            knownOrderIdsRef.current.add(o.id);
            if (!newestOrderName) {
              newestOrderName = `${o.first_name || o.firstName || ''} ${o.last_name || o.lastName || ''}`.trim() || `#${String(o.id).slice(-6)}`;
            }
          }
        });

        setOrders(prev => {
          const map = new Map<string, Order>();
          prev.forEach(o => map.set(o.id, o));
          orders.forEach((o: any) => map.set(o.id, o));
          const merged = Array.from(map.values());
          merged.sort((a, b) => new Date((b as any).created_at || 0).getTime() - new Date((a as any).created_at || 0).getTime());
          return merged;
        });
        setLastSyncAt(Date.now());

        if (hasNew) {
          playNewOrderSound();
          showToast(`🔔 New Order Received from ${newestOrderName}!`);
          // Stock was just deducted server-side — refresh the lean stock columns.
          void refreshStockQuietlyRef.current();
        }
      } else {
        setLastSyncAt(Date.now());
      }
    } catch(e) {}
  }, [playNewOrderSound]);

  useEffect(() => {
    if (!isAuthenticated) return;

    refreshAllData();

    // 1. Polling timer every 30 seconds for fallback order sync (Real-time subscription handles 0ms instant alerts)
    const interval = setInterval(syncNewOrders, 30000);

    // 2. Real-time Supabase Subscription for instant order updates
    const channel = supabase
      .channel('orders-realtime-channel')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders' }, (payload: any) => {
        const newOrder = payload.new as Order;
        if (newOrder && !knownOrderIdsRef.current.has(newOrder.id)) {
          knownOrderIdsRef.current.add(newOrder.id);
          setOrders(prev => [newOrder, ...prev.filter(o => o.id !== newOrder.id)]);
          playNewOrderSound();
          const custName = `${newOrder.first_name || newOrder.firstName || ''} ${newOrder.last_name || newOrder.lastName || ''}`.trim() || `#${String(newOrder.id).slice(-6)}`;
          showToast(`🔔 New Order Received from ${custName}!`);
          // Stock was just deducted server-side — refresh the lean stock columns.
          void refreshStockQuietlyRef.current();
        }
      })
      .subscribe();

    return () => {
      clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [isAuthenticated, syncNewOrders, playNewOrderSound]);

  // ── AUTOMATIC CATALOG PRODUCT STOCK SYNC WITH INVENTORY ITEMS ──
  // FIX: All product objects are spread into fresh copies (never mutated in-place)
  // so that React detects the change and re-renders the Products page.
  const syncProductsWithInventory = (currentProds: Product[], currentInv: InventoryItem[]) => {
    const prodUpdates: { id: string; variants: any[]; stock: number }[] = [];

    const updatedProds = currentProds.map(p => {
      // FIX: spread into a new object so React sees a reference change
      let updated = { ...p };
      let pChanged = false;
      let bItems = updated.bundleItems || (updated as any).bundle_items || [];
      if (typeof bItems === 'string') { try { bItems = JSON.parse(bItems); } catch(e) { bItems = []; } }

      // 1. Composite Bundle Pack stock recalculation
      if (Array.isArray(bItems) && bItems.length > 0) {
        let minStock = Infinity;
        bItems.forEach((b: any) => {
          const bQty = Number(b.qty) || 1;
          const targetSku = String(b.sku || b.productId || '').trim().toLowerCase();
          const invMatch = currentInv.find(i =>
            String(i.id || '').trim().toLowerCase() === targetSku ||
            String(i.sku || '').trim().toLowerCase() === targetSku
          );
          const cStock = invMatch ? (Number(invMatch.stock) || 0) : 0;
          minStock = Math.min(minStock, Math.floor(cStock / bQty));
        });
        const computedBStock = minStock === Infinity ? 0 : Math.max(0, minStock);
        if (updated.stock !== computedBStock) {
          pChanged = true;
          updated.stock = computedBStock;
          if (updated.variants && updated.variants.length > 0) {
            updated.variants = updated.variants.map((v: any, vi: number) =>
              vi === 0 ? { ...v, stock: computedBStock } : { ...v }
            );
          }
        }
      }
      // 2. Product with Variants
      else if (updated.variants && updated.variants.length > 0) {
        // Deep-clone variants so we never mutate the originals
        const variants: any[] = JSON.parse(JSON.stringify(updated.variants));
        variants.forEach((v: any) => {
          // If variant uses flavorSkus + flavorStock
          if (v.flavorSkus && typeof v.flavorSkus === 'object') {
            if (!v.flavorStock) v.flavorStock = {};
            Object.keys(v.flavorSkus).forEach(fKey => {
              const sku = String(v.flavorSkus[fKey] || '').trim().toLowerCase();
              if (sku) {
                const invMatch = currentInv.find(i =>
                  String(i.id || '').trim().toLowerCase() === sku ||
                  String(i.sku || '').trim().toLowerCase() === sku
                );
                if (invMatch && Number(v.flavorStock[fKey]) !== Number(invMatch.stock)) {
                  v.flavorStock[fKey] = Number(invMatch.stock) || 0;
                  pChanged = true;
                }
              }
            });
            const sumFStock = Object.values(v.flavorStock as Record<string,unknown>)
              .reduce((s: number, q: unknown) => s + (Number(q) || 0), 0);
            if (v.stock !== sumFStock) {
              v.stock = sumFStock;
              pChanged = true;
            }
          }
          // If variant uses single v.sku
          else if (v.sku) {
            const vSku = String(v.sku).trim().toLowerCase();
            const invMatch = currentInv.find(i =>
              String(i.id || '').trim().toLowerCase() === vSku ||
              String(i.sku || '').trim().toLowerCase() === vSku
            );
            if (invMatch && Number(v.stock) !== Number(invMatch.stock)) {
              v.stock = Number(invMatch.stock) || 0;
              pChanged = true;
            }
          }
        });

        const newTotStock = variants.reduce((s: number, vv: any) => s + (Number(vv.stock) || 0), 0);
        if (pChanged || updated.stock !== newTotStock) {
          updated.variants = variants;
          updated.stock = newTotStock;
          prodUpdates.push({ id: updated.id, variants, stock: newTotStock });
        }
      }
      // 3. Simple product without variants
      else {
        const pSku = String((updated as any).sku || updated.id || '').trim().toLowerCase();
        const invMatch = currentInv.find(i =>
          String(i.id || '').trim().toLowerCase() === pSku ||
          String(i.sku || '').trim().toLowerCase() === pSku ||
          (updated.name && String(i.name || '').trim().toLowerCase() === updated.name.trim().toLowerCase())
        );
        if (invMatch && Number(updated.stock) !== Number(invMatch.stock)) {
          updated = { ...updated, stock: Number(invMatch.stock) || 0 };
          prodUpdates.push({ id: updated.id, variants: [], stock: updated.stock });
          pChanged = true;
        }
      }

      return pChanged ? updated : p;
    });

    if (prodUpdates.length > 0) {
      // FIX: setProducts with a new array reference so React re-renders the Products page
      setProducts([...updatedProds]);
      safeSetLocalStorage('bb_products_cache', JSON.stringify(sanitizeProductsForCache(updatedProds)));
      // Use Promise.allSettled so all product writes are tracked together —
      // unlike forEach(async), no write is silently abandoned.
      // We intentionally do not await this so syncProductsWithInventory stays
      // synchronous (callers depend on its return value).
      void Promise.allSettled(
        prodUpdates.map(u =>
          supabase.from('products').update({ variants: u.variants, stock: u.stock }).eq('id', u.id)
        )
      );
    }

    return updatedProds;
  };

  // ── INVENTORY MUTATIONS ──
  const handleSaveInventoryItem = async (item: InventoryItem) => {
    const payload = { ...item, _lastUpdated: new Date().toISOString() };
    const dbPayload = toDbInventoryPayload(payload);

    try {
      const euMap = JSON.parse(localStorage.getItem('bb_inventory_stock_eu_map') || '{}');
      euMap[item.id] = Number(item.stock_eu) || 0;
      safeSetLocalStorage('bb_inventory_stock_eu_map', JSON.stringify(euMap));
    } catch(e) {}

    // FIX: Build nextInv SYNCHRONOUSLY before calling setInventoryItems so it is
    // not empty when passed to syncProductsWithInventory (React setState is async).
    const prevInv = inventoryItems;
    const nextInv = [...prevInv];
    const idx = nextInv.findIndex(x => x.id === item.id);
    if (idx >= 0) nextInv[idx] = payload;
    else nextInv.push(payload);

    setInventoryItems(nextInv);
    safeSetLocalStorage('bb_inventory_items', JSON.stringify(nextInv));

    // FIX: Use productsRef.current so we always have the latest products,
    // not a stale closure snapshot.
    syncProductsWithInventory(productsRef.current, nextInv);

    try {
      const { error } = await upsertInventoryRows(dbPayload);
      if (error) {
        console.warn("Supabase inventory upsert failed, rolling back:", error.message);
        setInventoryItems(prevInv);
        safeSetLocalStorage('bb_inventory_items', JSON.stringify(prevInv));
        showToast("Save failed — changes rolled back. Try again.", "error");
      }
    } catch(e) {
      console.warn("Supabase inventory upsert exception, rolling back:", e);
      setInventoryItems(prevInv);
      safeSetLocalStorage('bb_inventory_items', JSON.stringify(prevInv));
      showToast("Save failed — changes rolled back. Try again.", "error");
    }
  };

  const handleSaveBulkInventoryItems = async (items: InventoryItem[]) => {
    const payloads = items.map(i => ({ ...i, _lastUpdated: new Date().toISOString() }));
    const dbPayloads = payloads.map(toDbInventoryPayload);

    try {
      const euMap = JSON.parse(localStorage.getItem('bb_inventory_stock_eu_map') || '{}');
      items.forEach(i => {
        euMap[i.id] = Number(i.stock_eu) || 0;
      });
      safeSetLocalStorage('bb_inventory_stock_eu_map', JSON.stringify(euMap));
    } catch(e) {}

    // Snapshot for rollback in case the DB write fails
    const prevBulkInv = inventoryItems;

    // FIX: Build nextInv synchronously before setState (same race condition fix as above)
    const nextInv = [...prevBulkInv];
    payloads.forEach(item => {
      const idx = nextInv.findIndex(x => x.id === item.id);
      if (idx >= 0) nextInv[idx] = { ...nextInv[idx], ...item };
      else nextInv.push(item);
    });

    setInventoryItems(nextInv);
    safeSetLocalStorage('bb_inventory_items', JSON.stringify(nextInv));

    // FIX: Use productsRef.current for latest products
    syncProductsWithInventory(productsRef.current, nextInv);

    try {
      const { error } = await upsertInventoryRows(dbPayloads);
      if (error) {
        console.warn("Supabase bulk inventory upsert failed, rolling back:", error.message);
        setInventoryItems(prevBulkInv);
        safeSetLocalStorage('bb_inventory_items', JSON.stringify(prevBulkInv));
        showToast("Bulk save failed — changes rolled back. Try again.", "error");
      }
    } catch(e) {
      console.warn("Supabase bulk inventory upsert exception, rolling back:", e);
      setInventoryItems(prevBulkInv);
      safeSetLocalStorage('bb_inventory_items', JSON.stringify(prevBulkInv));
      showToast("Bulk save failed — changes rolled back. Try again.", "error");
    }
  };

  // ── DELIVERY PRICE MUTATIONS ──
  const syncHiddenWilayasToDb = async (allDps: DeliveryPrice[]) => {
    const hiddenWilayaNames = allDps.filter(d => d.is_hidden).map(d => d.wilaya);
    try {
      await supabase.from('settings').upsert([
        { key: 'hidden_wilayas', value: JSON.stringify(hiddenWilayaNames) }
      ], { onConflict: 'key' });
    } catch(e) {}
  };

  const handleSaveDeliveryPrice = async (dp: DeliveryPrice) => {
    const dbPayload = {
      id: dp.id,
      wilaya: dp.wilaya,
      home_price: Number(dp.home_price) || 0,
      office_price: Number(dp.office_price) || 0
    };

    let updatedList: DeliveryPrice[] = [];
    setDeliveryPrices(prev => {
      const idx = prev.findIndex(x => String(x.id) === String(dp.id));
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = dp;
        updatedList = next;
        return next;
      }
      updatedList = [...prev, dp];
      return updatedList;
    });

    try {
      await supabase.from('delivery_prices').upsert([dbPayload], { onConflict: 'id' });
      await syncHiddenWilayasToDb(updatedList);
    } catch(e) {}
  };

  const handleSaveBulkDeliveryPrices = async (dps: DeliveryPrice[]) => {
    const dbPayloads = dps.map(dp => ({
      id: dp.id,
      wilaya: dp.wilaya,
      home_price: Number(dp.home_price) || 0,
      office_price: Number(dp.office_price) || 0
    }));

    let updatedList: DeliveryPrice[] = [];
    setDeliveryPrices(prev => {
      const map = new Map(prev.map(x => [String(x.id), x]));
      dps.forEach(dp => map.set(String(dp.id), dp));
      updatedList = Array.from(map.values());
      return updatedList;
    });

    try {
      await supabase.from('delivery_prices').upsert(dbPayloads, { onConflict: 'id' });
      await syncHiddenWilayasToDb(updatedList);
      showToast(`Updated rates for ${dps.length} Wilayas!`);
    } catch(e) {}
  };

  // ── PROMO CODE MUTATIONS ──
  const handleSavePromoCode = async (promo: Partial<PromoCode>) => {
    const promoId = promo.id || `promo_${Date.now()}`;
    const dbPayload = {
      id: promoId,
      code: promo.code?.toUpperCase().trim(),
      type: promo.type || 'percent',
      value: Number(promo.value) || 0,
      min_order: Number(promo.minOrder) || 0,
      max_uses: promo.maxUses !== undefined && promo.maxUses !== null ? Number(promo.maxUses) : null,
      expiry: promo.expiry || null,
      status: promo.status || 'active',
      apply_to_all: promo.applyToAll !== false
    };

    const newObj: PromoCode = {
      id: promoId,
      code: promo.code?.toUpperCase().trim() || '',
      type: promo.type || 'percent',
      value: Number(promo.value) || 0,
      minOrder: Number(promo.minOrder) || 0,
      maxUses: promo.maxUses !== undefined && promo.maxUses !== null ? Number(promo.maxUses) : null,
      uses: promo.uses || 0,
      expiry: promo.expiry || '',
      status: promo.status || 'active',
      applyToAll: promo.applyToAll !== false
    };

    setPromoCodes(prev => {
      const idx = prev.findIndex(p => p.id === promoId);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], ...newObj };
        return next;
      }
      return [newObj, ...prev];
    });

    try {
      const { error } = await supabase.from('promo_codes').upsert([dbPayload], { onConflict: 'id' });
      if (error) throw error;
      showToast(promo.id ? '✓ Promo code updated!' : '✓ Promo code created!');
    } catch(e: any) {
      console.error("Error saving promo code:", e.message);
      showToast('Saved locally', 'info');
    }
  };

  const handleDeletePromoCode = async (id: string) => {
    setPromoCodes(prev => prev.filter(p => p.id !== id));
    try {
      await supabase.from('promo_codes').delete().eq('id', id);
      showToast('Promo code deleted', 'info');
    } catch(e) {}
  };

  const handleTogglePromoStatus = async (id: string, newStatus: 'active' | 'inactive') => {
    setPromoCodes(prev => prev.map(p => p.id === id ? { ...p, status: newStatus } : p));
    try {
      await supabase.from('promo_codes').update({ status: newStatus }).eq('id', id);
      showToast(`Promo status set to ${newStatus}`);
    } catch(e) {}
  };

  // ── WHOLESALE CATALOGUE MUTATIONS ──
  const handleSaveWholesaleProduct = async (product: Partial<WholesaleProduct>) => {
    const id = product.id || `whs_${Date.now()}`;
    const gallery = Array.isArray(product.image_urls)
      ? product.image_urls.map((u) => String(u || '').trim()).filter(Boolean)
      : [];
    const cover = gallery[0] || String(product.image_url || '').trim();
    const images = gallery.length ? gallery : (cover ? [cover] : []);
    const row = {
      id,
      name: String(product.name || '').trim(),
      description: String(product.description || '').trim(),
      price: Number(product.price) || 0,
      image_url: cover,
      image_urls: images,
      active: product.active !== false,
      sort_order: Number(product.sort_order) || 0,
    };
    const next: WholesaleProduct = { ...row, created_at: product.created_at };

    setWholesaleProducts(prev => {
      const idx = prev.findIndex(p => p.id === id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], ...next };
        return copy;
      }
      return [next, ...prev];
    });

    try {
      const { error } = await supabase.from('wholesale_products').upsert([row], { onConflict: 'id' });
      if (error) throw error;
      showToast(product.id ? '✓ Wholesale product updated' : '✓ Wholesale product added');
    } catch (e: any) {
      console.error('Error saving wholesale product:', e?.message || e);
      showToast('Could not save product', 'error');
    }
  };

  const handleDeleteWholesaleProduct = async (id: string) => {
    setWholesaleProducts(prev => prev.filter(p => p.id !== id));
    try {
      const { error } = await supabase.from('wholesale_products').delete().eq('id', id);
      if (error) throw error;
      showToast('Wholesale product deleted', 'info');
    } catch (e: any) {
      console.error('Error deleting wholesale product:', e?.message || e);
      showToast('Could not delete product', 'error');
    }
  };

  const handleWholesaleAccessAction = async (action: 'setPassword' | 'rotateLink', password?: string) => {
    const res = await fetch('/api/config?wholesale=admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAdminAuthHeaders() },
      body: JSON.stringify({ action, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (isAdminAuthError(res.status)) {
      clearAdminSession();
      setIsAuthenticated(false);
      throw new Error('Admin session expired');
    }
    if (!res.ok || !data.success) throw new Error(data.error || 'Request failed');
    if (data.config) {
      setWholesaleConfig(prev => ({ ...prev, ...data.config }));
    }
    showToast(action === 'setPassword' ? '✓ Wholesale password updated — visitors signed out' : '✓ Private link rotated — old link no longer works');
  };

  // ── BUNDLE MUTATIONS ──
  
  const handleSaveGiftConfig = async (config: any) => {
setGiftConfig(config);
    const dbPayload = {
      id: 1,
      enabled: config.enabled,
      threshold: config.threshold,
      condition_type: config.condition_type || 'amount',
      required_products: Array.isArray(config.required_products) ? config.required_products.map(String) : [],
      product_id: config.product_id,
      variant_index: config.variant_index,
      flavor: config.flavor,
      message_en: config.message_en,
      message_fr: config.message_fr,
      message_ar: config.message_ar,
    };
    const res = await supabase.from('gift_config').upsert([dbPayload], { onConflict: 'id' });
    if (res && res.error) {
      showToast('Error saving gift config: ' + res.error.message, 'error');
    } else {
      showToast('Gift config saved successfully!', 'success');
    }
  };

  const handleSaveBundle = async (bundle: BundleConfig) => {
    const dbPayload = {
      id: 1,
      bundle_id: bundle.bundleId || '',
      title_en: bundle.titleEn || null,
      title_fr: bundle.titleFr || null,
      title_ar: bundle.titleAr || null,
      description_en: bundle.descriptionEn || null,
      description_fr: bundle.descriptionFr || null,
      description_ar: bundle.descriptionAr || null
    };

    setBundleConfig(bundle);

    try {
      const { error } = await supabase.from('bundle').upsert([dbPayload], { onConflict: 'id' });
      if (error) throw error;
      showToast('✓ Featured Bundle offer saved successfully!');
    } catch(e: any) {
      console.error("Error saving bundle:", e.message);
      showToast('Saved locally', 'info');
    }
  };

  const handleDeleteDeliveryPrice = async (id: string | number) => {
    let updatedList: DeliveryPrice[] = [];
    setDeliveryPrices(prev => {
      updatedList = prev.filter(x => String(x.id) !== String(id));
      return updatedList;
    });
    try {
      await supabase.from('delivery_prices').delete().eq('id', id);
      await syncHiddenWilayasToDb(updatedList);
    } catch(e) {}
  };

  const handleDeleteInventoryItem = async (id: string) => {
    try {
      await supabase.from('inventory_items').delete().eq('id', id);
    } catch(e) {}

    try {
      const euMap = JSON.parse(localStorage.getItem('bb_inventory_stock_eu_map') || '{}');
      delete euMap[id];
      safeSetLocalStorage('bb_inventory_stock_eu_map', JSON.stringify(euMap));
    } catch(e) {}

    const nextInv = inventoryItems.filter(x => x.id !== id);
    setInventoryItems(nextInv);
    safeSetLocalStorage('bb_inventory_items', JSON.stringify(nextInv));
    showToast("✓ Inventory item deleted!");
  };

  const handleDeleteBulkInventoryItems = async (ids: string[]) => {
    if (!ids || ids.length === 0) return;
    const idSet = new Set(ids);

    // Single batched DELETE instead of N serial calls
    try {
      await supabase.from('inventory_items').delete().in('id', ids);
    } catch(e) {
      console.warn("Bulk inventory delete error:", e);
    }

    try {
      const euMap = JSON.parse(localStorage.getItem('bb_inventory_stock_eu_map') || '{}');
      ids.forEach(id => { delete euMap[id]; });
      safeSetLocalStorage('bb_inventory_stock_eu_map', JSON.stringify(euMap));
    } catch(e) {}

    // Build nextInv in one pass so no deletion is lost to a stale state snapshot
    const nextInv = inventoryItems.filter(x => !idSet.has(x.id));
    setInventoryItems(nextInv);
    safeSetLocalStorage('bb_inventory_items', JSON.stringify(nextInv));
    showToast(`✓ ${ids.length} inventory items deleted!`);
  };

  // ── CATEGORIES MUTATIONS ──
  const handleSaveCategory = async (cat: Category, subNames: string[]) => {
    const dbCat = { id: cat.id, name: cat.name };

    try {
      await supabase.from('categories').upsert(dbCat, { onConflict: 'id' });

      // Upsert subcategories
      for (const subName of subNames) {
        const existing = subCategories.find(s => s.name.toLowerCase() === subName.toLowerCase() && s.categoryIds.includes(cat.id));
        if (!existing) {
          await supabase.from('sub_categories').insert({
            id: `sub_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
            name: subName,
            category_ids: cat.id
          });
        }
      }
    } catch (e) {}

    await refreshAllData();
  };

  const handleDeleteCategory = async (id: string) => {
    try {
      await supabase.from('sub_categories').delete().like('category_ids', `%${id}%`);
      await supabase.from('categories').delete().eq('id', id);
    } catch(e) {}

    await refreshAllData();
    showToast("✓ Category deleted!");
  };

  const handleDeleteSubCategory = async (subId: string) => {
    try {
      await supabase.from('sub_categories').delete().eq('id', subId);
    } catch(e) {}

    await refreshAllData();
    showToast("✓ Sub-category deleted!");
  };

  // ── PRODUCTS MUTATIONS ──
  const handleSaveProduct = async (prod: Product) => {
    const payload = { ...prod, status: prod.status || 'active', hidden: prod.hidden || false };
    const dbPayload = {
      id: payload.id,
      name: payload.name,
      brand: payload.brand || '',
      category_ids: (payload.categoryIds || []).join(','),
      sub_category_ids: (payload.subCategoryIds || []).join(','),
      description: payload.description || '',
      nutritional_facts: payload.nutritionalFacts || '',
      benefits: payload.benefits || '',
      image_url: payload.imageUrl,
      variants: payload.variants || [],
      // Embed flavor images inside the flavors JSONB array as {name, image} objects
      flavors: (payload.flavors || []).map((name: any) => ({
        name: String(name),
        image: ((payload.flavorImages || {})[String(name)]) || ''
      })),
      stock: payload.stock,
      discount: payload.discount || 0,
      status: payload.status,
      hidden: payload.hidden,
      allow_promo: payload.allowPromo !== false,
      promo_code_ids: (payload.promoCodeIds || []).join(','),
      bundle_items: payload.bundleItems || []
    };

    setProducts(prev => {
      const nextProds = [...prev];
      const idx = nextProds.findIndex(p => p.id === payload.id);
      if (idx >= 0) nextProds[idx] = payload;
      else nextProds.push(payload);
      safeSetLocalStorage('bb_products_cache', JSON.stringify(nextProds));
      return nextProds;
    });

    try {
      const { error } = await supabase.from('products').upsert(dbPayload, { onConflict: 'id' });
      if (error) console.warn("Supabase save product notice:", error.message);
    } catch(e) {}
  };

  const handleDeleteProduct = async (id: string) => {
    try {
      await supabase.from('products').delete().eq('id', id);
    } catch(e) {}

    const nextProds = products.filter(p => p.id !== id);
    setProducts(nextProds);
    safeSetLocalStorage('bb_products_cache', JSON.stringify(nextProds));
    showToast("✓ Product deleted!");
  };

  // ── STOCK ADJUSTMENT HELPER FOR ORDERS ──
  const adjustInventoryAndProductStock = async (items: any[], direction: number) => {
    // direction: -1 = deduct stock (order placed/active), +1 = restore stock (order canceled/deleted)
    if (!items || items.length === 0) return true;

    let updatedInventory = [...inventoryItemsRef.current];
    let updatedProducts = [...productsRef.current];
    
    // Track unique IDs that were modified so we can batch them efficiently and avoid duplicate requests.
    const invModifiedIds = new Set<string>();
    const prodModifiedIds = new Set<string>();

    // ── COMPOSITE BUNDLE PACK ────────────────────────────────────────────────
    // A bundle is not stocked itself: it is stocked by its components. Selling one
    // pack deducts `component.qty` of every component SKU, and the bundle's own
    // stock is re-derived as the scarcest component allows. Components are
    // resolved by SKU first (the SKU is the inventory identity), the product id
    // is only a fallback.
    const adjustBundleStock = async (bundleProd: any, bItems: any[], qty: number, depth: number): Promise<void> => {
      if (depth > 5) return;

      for (const bItem of bItems) {
        const componentQty = (Number(bItem.qty) || 1) * qty;
        const compTargetId = String(bItem.sku || bItem.productId || '').trim().toLowerCase();
        const compSku = String(bItem.sku || '').trim().toLowerCase();
        const compFlavor = String(bItem.flavor || '').trim().toLowerCase();
        const compVariant = String(bItem.variant || '').trim().toLowerCase();

        // Deduct / restore stock for component SKU in Inventory
        if (compTargetId) {
          const invIdx = updatedInventory.findIndex(i =>
            String(i.id || '').trim().toLowerCase() === compTargetId ||
            String(i.sku || (i as any).sku_id || '').trim().toLowerCase() === compTargetId
          );
          if (invIdx >= 0) {
            const invItem = { ...updatedInventory[invIdx] };
            const newInvStock = Math.max(0, (Number(invItem.stock) || 0) + direction * componentQty);
            invItem.stock = newInvStock;
            updatedInventory[invIdx] = invItem;
            invModifiedIds.add(invItem.id);
          }
        }

        // Deduct / restore stock for component in Catalog Products
        const compProd = updatedProducts.find(p => {
          const pId = String(p.id).trim().toLowerCase();
          if (pId === compTargetId) return true;
          if (compSku && pId === compSku) return true;
          if (!p.variants || !Array.isArray(p.variants)) return false;
          return p.variants.some((v: any) => {
            const vSku = String(v.sku || '').trim().toLowerCase();
            if (vSku && (vSku === compTargetId || (compSku && vSku === compSku))) return true;
            if (v.flavorSkus && typeof v.flavorSkus === 'object') {
              return Object.values(v.flavorSkus).some((s: any) => {
                const fs = String(s || '').trim().toLowerCase();
                return fs && (fs === compTargetId || (compSku && fs === compSku));
              });
            }
            return false;
          });
        });

        if (compProd && compProd.variants && compProd.variants.length > 0) {
          const cVariants = JSON.parse(JSON.stringify(compProd.variants));
          let cIdx = cVariants.findIndex((v: any) => {
            const vSku = String(v.sku || '').trim().toLowerCase();
            if (vSku && (vSku === compTargetId || (compSku && vSku === compSku))) return true;
            if (compSku && v.flavorSkus && typeof v.flavorSkus === 'object') {
              const fSku = String((v.flavorSkus as any)[compFlavor] || '').trim().toLowerCase();
              if (fSku && fSku === compSku) return true;
              if (Object.values(v.flavorSkus as any).some((s: any) => String(s || '').trim().toLowerCase() === compSku)) return true;
            }
            return !!compVariant && String(v.weight || v.label || '').toLowerCase().includes(compVariant);
          });
          if (cIdx < 0) cIdx = 0;
          if (cVariants[cIdx]) {
            const v = cVariants[cIdx];
            if (v.flavorStock && Object.keys(v.flavorStock).length > 0) {
              const targetFlavor = bItem.flavor || Object.keys(v.flavorStock)[0];
              if (v.flavorStock[targetFlavor] !== undefined) {
                const curF = Number(v.flavorStock[targetFlavor]) || 0;
                v.flavorStock[targetFlavor] = Math.max(0, curF + direction * componentQty);
              }
              v.stock = Object.values(v.flavorStock).reduce((s: number, q: any) => s + Number(q), 0);
            } else {
              v.stock = Math.max(0, (Number(v.stock) || 0) + direction * componentQty);
            }
            cVariants[cIdx] = v;
            const cStock = cVariants.reduce((s: number, vv: any) => s + (Number(vv.stock) || 0), 0);
            compProd.variants = cVariants;
            compProd.stock = cStock;
            prodModifiedIds.add(compProd.id);
          }
        }

        // Nested bundle (a bundle containing another bundle)
        if (compProd) {
          let nested = compProd.bundleItems || (compProd as any).bundle_items || [];
          if (typeof nested === 'string') { try { nested = JSON.parse(nested); } catch(e) { nested = []; } }
          if (Array.isArray(nested) && nested.length > 0) {
            await adjustBundleStock(compProd, nested, componentQty, depth + 1);
          }
        }
      }

      // Recalculate bundle stock for this bundle product itself based on component inventory
      let minBStock = Infinity;
      for (const bItem of bItems) {
        const bQty = Number(bItem.qty) || 1;
        const targetSku = String(bItem.sku || bItem.productId || '').trim().toLowerCase();
        const invMatch = updatedInventory.find(i =>
          String(i.id || '').trim().toLowerCase() === targetSku ||
          String(i.sku || (i as any).sku_id || '').trim().toLowerCase() === targetSku
        );
        const cStock = invMatch ? (Number(invMatch.stock) || 0) : 0;
        minBStock = Math.min(minBStock, Math.floor(cStock / bQty));
      }
      const finalBStock = minBStock === Infinity ? Math.max(0, (Number(bundleProd.stock) || 0) + direction * qty) : Math.max(0, minBStock);
      bundleProd.stock = finalBStock;
      if (bundleProd.variants && bundleProd.variants.length > 0) bundleProd.variants[0].stock = finalBStock;
      prodModifiedIds.add(bundleProd.id);
    };

    for (const item of items) {
      const qty = Number(item.qty) || 1;
      const rawProdId = String(item.productId || item.product_id || '').trim();
      const rawItemName = String(item.name || item.product_name || '').trim().toLowerCase();
      const itemVariantLabel = String(item.variant || '').trim().toLowerCase();
      const itemFlavor = String(item.flavor || '').trim().toLowerCase();
      const cleanVar = itemVariantLabel.split('/')[0].replace(/\s+/g, '');

      // 0. DIRECT INVENTORY SKU SALE: if the sold id is itself an inventory SKU,
      // deduct/restore EXACTLY that record. This prevents the catalog variant
      // flavorSkus mapping from redirecting the write to a different SKU
      // (e.g. creatine size ladder), and product stocks re-derive from
      // inventory via syncProductsWithInventory below.
      if (rawProdId) {
        const directInvIdx = updatedInventory.findIndex(i =>
          String(i.id || '').trim().toLowerCase() === rawProdId.toLowerCase()
        );
        if (directInvIdx >= 0) {
          // A composite bundle must always be unpacked, even when a catalog
          // product happens to share its id with an inventory SKU.
          const idProd = updatedProducts.find(p => p.id === rawProdId);
          let idBundleItems: any[] = idProd ? (idProd.bundleItems || (idProd as any).bundle_items || []) : [];
          if (typeof idBundleItems === 'string') { try { idBundleItems = JSON.parse(idBundleItems); } catch(e) { idBundleItems = []; } }
          const isBundleProduct = Array.isArray(idBundleItems) && idBundleItems.length > 0;

          if (!isBundleProduct) {
            const invItem = { ...updatedInventory[directInvIdx] };
            const newInvStock = Math.max(0, (Number(invItem.stock) || 0) + direction * qty);
            invItem.stock = newInvStock;
            updatedInventory[directInvIdx] = invItem;
            invModifiedIds.add(invItem.id);
            continue;
          }
        }
      }

      // 1. Try finding matching product in Catalog Products.
      //    An exact id match always wins over the looser name / SKU matching,
      //    otherwise a bundle can be hijacked by a similarly named product.
      let prod = rawProdId ? updatedProducts.find(p => p.id === rawProdId) : undefined;
      if (!prod) {
        prod = updatedProducts.find(p => {
          const pName = p.name.toLowerCase().trim();
          if (pName === rawItemName || rawItemName.includes(pName) || pName.includes(rawItemName)) return true;
          // Check if rawProdId matches any SKU inside product variants
          if (rawProdId && p.variants && Array.isArray(p.variants)) {
            return p.variants.some((v: any) => {
              if (v.sku && String(v.sku).toLowerCase() === rawProdId.toLowerCase()) return true;
              if (v.flavorSkus) {
                return Object.values(v.flavorSkus).some((s: any) => String(s).toLowerCase() === rawProdId.toLowerCase());
              }
              return false;
            });
          }
          return false;
        });
      }

      if (prod) {
        // 1a. If Product is a Composite Bundle Pack, unpack and deduct stock for each included SKU / product component
        let bItems = prod.bundleItems || (prod as any).bundle_items || [];
        if (typeof bItems === 'string') { try { bItems = JSON.parse(bItems); } catch(e) { bItems = []; } }

        if (Array.isArray(bItems) && bItems.length > 0) {
          await adjustBundleStock(prod, bItems, qty, 0);
          continue;
        }

        const variants = JSON.parse(JSON.stringify(prod.variants || []));

        // 1b. If Product has NO variants (e.g. Egg White / Simple Products)
        if (variants.length === 0) {
          const curStock = Number(prod.stock) || 0;
          const newGlobalStock = Math.max(0, curStock + direction * qty);
          prod.stock = newGlobalStock;

          // Deduct from prod.flavors if present
          if (prod.flavors && Array.isArray(prod.flavors)) {
            const flavors = JSON.parse(JSON.stringify(prod.flavors));
            const fIdx = flavors.findIndex((f: any) => {
              const fName = typeof f === 'object' ? String(f.name || '').trim().toLowerCase() : String(f).trim().toLowerCase();
              return fName === itemFlavor;
            });
            if (fIdx >= 0 && typeof flavors[fIdx] === 'object') {
              const curFQ = Number(flavors[fIdx].qty) || 0;
              flavors[fIdx].qty = Math.max(0, curFQ + direction * qty);
              prod.flavors = flavors;
            }
          }

          prodModifiedIds.add(prod.id);

          // Also sync linked SKU or Name in Inventory Items
          const targetSku = String((prod as any).sku || prod.id || '').trim().toLowerCase();
          const invIdx = updatedInventory.findIndex(i => 
            String(i.id || '').trim().toLowerCase() === targetSku ||
            String(i.sku || (i as any).sku_id || '').trim().toLowerCase() === targetSku ||
            (rawProdId && String(i.id || '').trim().toLowerCase() === rawProdId.toLowerCase()) ||
            (rawProdId && String(i.sku || (i as any).sku_id || '').trim().toLowerCase() === rawProdId.toLowerCase()) ||
            (rawItemName.length > 2 && String(i.name || '').trim().toLowerCase() === rawItemName)
          );
          if (invIdx >= 0) {
            const invItem = { ...updatedInventory[invIdx] };
            const newInvStock = Math.max(0, (Number(invItem.stock) || 0) + direction * qty);
            invItem.stock = newInvStock;
            updatedInventory[invIdx] = invItem;
            invModifiedIds.add(invItem.id);
          }

          continue;
        }

        // 1c. Product HAS variants
        let matchedIdx = -1;

        if (cleanVar) {
          matchedIdx = variants.findIndex((v: any) => {
            if (typeof v !== 'object') return String(v).toLowerCase().replace(/\s+/g, '') === cleanVar;
            const vWeight = String(v.weight || '').toLowerCase().replace(/\s+/g, '');
            const vUnit = String(v.unit || '').toLowerCase().replace(/\s+/g, '');
            const vCombo = (vWeight + vUnit);
            const vLabel = String(v.label || v.name || '').toLowerCase().replace(/\s+/g, '');
            const vSku = String(v.sku || '').toLowerCase().replace(/\s+/g, '');
            return vCombo === cleanVar || vWeight === cleanVar || vLabel === cleanVar || vSku === cleanVar || cleanVar.includes(vWeight) || (v.sku && String(v.sku).toLowerCase() === rawProdId.toLowerCase());
          });
        }
        if (matchedIdx < 0 && rawProdId) {
          matchedIdx = variants.findIndex((v: any) => {
            if (v.sku && String(v.sku).toLowerCase() === rawProdId.toLowerCase()) return true;
            if (v.flavorSkus) {
              return Object.values(v.flavorSkus).some((s: any) => String(s).toLowerCase() === rawProdId.toLowerCase());
            }
            return false;
          });
        }
        // Fallback: If no specific variant matched, default to first variant so stock is ALWAYS deducted!
        if (matchedIdx < 0) matchedIdx = 0;

        if (matchedIdx >= 0 && variants[matchedIdx]) {
          const v = variants[matchedIdx];
          let matchedFlavorKey = '';

          if (itemFlavor && v.flavorStock) {
            matchedFlavorKey = Object.keys(v.flavorStock).find(k => k.trim().toLowerCase() === itemFlavor) || '';
          }
          if (!matchedFlavorKey && v.flavorStock && Object.keys(v.flavorStock).length === 1) {
            matchedFlavorKey = Object.keys(v.flavorStock)[0];
          }

          let linkedSku = '';
          if (matchedFlavorKey && v.flavorSkus) {
            linkedSku = v.flavorSkus[matchedFlavorKey] || '';
          }
          if (!linkedSku && v.sku) linkedSku = v.sku;

          if (matchedFlavorKey && v.flavorStock) {
            const curFStock = Number(v.flavorStock[matchedFlavorKey]) || 0;
            v.flavorStock[matchedFlavorKey] = Math.max(0, curFStock + direction * qty);
            v.stock = Object.values(v.flavorStock).reduce((s: number, q: any) => s + Number(q), 0);
          } else {
            v.stock = Math.max(0, (Number(v.stock) || 0) + direction * qty);
          }

          variants[matchedIdx] = v;
          const newGlobalStock = variants.reduce((s: number, vv: any) => s + (Number(vv.stock) || 0), 0);
          prod.variants = variants;
          prod.stock = newGlobalStock;
          prodModifiedIds.add(prod.id);

          // Also update linked SKU in Inventory
          const skuSearch = (linkedSku || rawProdId).trim().toLowerCase();
          if (skuSearch) {
            const invIdx = updatedInventory.findIndex(i => 
              String(i.id || '').trim().toLowerCase() === skuSearch ||
              String(i.sku || (i as any).sku_id || '').trim().toLowerCase() === skuSearch ||
              (rawItemName.length > 2 && String(i.name || '').trim().toLowerCase() === rawItemName)
            );
            if (invIdx >= 0) {
              const invItem = { ...updatedInventory[invIdx] };
              const newInvStock = Math.max(0, (Number(invItem.stock) || 0) + direction * qty);
              invItem.stock = newInvStock;
              updatedInventory[invIdx] = invItem;
              invModifiedIds.add(invItem.id);
            }
          }
          continue;
        }
      }

      // 2. Direct SKU or Name deduction in Inventory Items (ALWAYS update inventory_items stock)
      const targetClean = (rawProdId || rawItemName).toLowerCase();
      if (targetClean) {
        const invIdx = updatedInventory.findIndex(i => 
          String(i.id || '').trim().toLowerCase() === targetClean ||
          String(i.sku || (i as any).sku_id || '').trim().toLowerCase() === targetClean ||
          (rawItemName.length > 2 && (
            String(i.name || '').trim().toLowerCase() === rawItemName ||
            rawItemName.includes(String(i.name || '').trim().toLowerCase())
          ))
        );
        if (invIdx >= 0) {
          const invItem = { ...updatedInventory[invIdx] };
          const newInvStock = Math.max(0, (Number(invItem.stock) || 0) + direction * qty);
          invItem.stock = newInvStock;
          updatedInventory[invIdx] = invItem;
          invModifiedIds.add(invItem.id);
        }
      }
    }

    if (invModifiedIds.size > 0) {
      inventoryItemsRef.current = updatedInventory;
      setInventoryItems([...updatedInventory]);
      safeSetLocalStorage('bb_inventory_items', JSON.stringify(updatedInventory));
    }
    if (prodModifiedIds.size > 0) {
      productsRef.current = updatedProducts;
      setProducts([...updatedProducts]);
      safeSetLocalStorage('bb_products_cache', JSON.stringify(updatedProducts));
    }

    // Always run automatic catalog product sync to ensure all variant & flavor stocks stay 100% refreshed
    syncProductsWithInventory(updatedProducts, updatedInventory);
    productsRef.current = updatedProducts;

    // Persist stock changes efficiently using concurrent Promise execution.
    let allSynced = true;
    const dbPromises: Promise<any>[] = [];

    invModifiedIds.forEach(id => {
      const invItem = updatedInventory.find(i => i.id === id);
      if (!invItem) return;
      dbPromises.push(
        supabase.from('inventory_items')
          .update({ stock: invItem.stock })
          .eq('id', id)
          .then((res: any) => {
            if (res.error) {
              console.warn("Inventory stock write failed:", id, res.error);
              allSynced = false;
            }
          })
      );
    });

    prodModifiedIds.forEach(id => {
      const prodItem = updatedProducts.find(p => p.id === id);
      if (!prodItem) return;
      dbPromises.push(
        supabase.from('products')
          .update({ variants: prodItem.variants, stock: prodItem.stock })
          .eq('id', id)
          .then((res: any) => {
            if (res.error) {
              console.warn("Product stock write failed:", id, res.error);
              allSynced = false;
            }
          })
      );
    });

    await Promise.allSettled(dbPromises);
    return allSynced;
  };

  // ── BUDGET ADJUSTMENT HELPER (DZD & EUR) ──
  const adjustBudget = async (currency: 'DZD' | 'EUR', amount: number) => {
    if (!amount || amount === 0) return;

    setSettings(prev => {
      if (currency === 'EUR') {
        const currentEur = parseFloat(prev.budget_eur) || 0;
        const newEur = parseFloat((currentEur + amount).toFixed(2)).toString();
        supabase.from('settings').upsert([{ key: 'budget_eur', value: newEur }]).then();
        return { ...prev, budget_eur: newEur };
      } else {
        const currentDzd = parseFloat(prev.budget_dzd) || 0;
        const newDzd = Math.round(currentDzd + amount).toString();
        supabase.from('settings').upsert([{ key: 'budget_dzd', value: newDzd }]).then();
        return { ...prev, budget_dzd: newDzd };
      }
    });
  };

  const adjustDzdBudget = (amount: number) => adjustBudget('DZD', amount);

  const getOrderSubtotal = (o: Order) => {
    if (!o) return 0;
    const delCost = Number(o.delivery_cost !== undefined ? o.delivery_cost : (o.deliveryCost || 0));
    const promoDisc = Number((o as any).promo_discount !== undefined ? (o as any).promo_discount : (o.promoDiscount || 0));
    const tot = Number(o.total || 0);

    if (tot > 0) {
      return Math.max(0, tot - delCost);
    }

    const sub = Number(o.subtotal || 0);
    return Math.max(0, sub - promoDisc);
  };

  // ── ORDER MUTATIONS ──
  const handleUpdateOrderStatus = async (orderId: string, newStatus: Order['status']) => {
    const existing = orders.find(o => o.id === orderId);
    let budgetReverted = false;

    if (existing && existing.status !== newStatus) {
      // A Pre-Order row mirrors a pre-order whose stock was reserved when the
      // pre-order was created — its own delete/toggle path owns that stock.
      const stockOwnedByPreorder = existing.source === 'Pre-Order';
      // Stock management: restore stock if canceled, deduct stock if un-canceled
      if (newStatus === 'canceled' && existing.status !== 'canceled') {
        if (!stockOwnedByPreorder) await adjustInventoryAndProductStock(existing.items || [], +1);
        
        // Revert budget if the order had payments logged
        const currentPaid = Number(existing.paid_amount) || 0;
        if (currentPaid > 0) {
          const deliveryCost = Number(existing.deliveryCost || existing.delivery_cost) || 0;
          const budgetContribution = Math.max(0, currentPaid - deliveryCost);
          if (budgetContribution > 0) {
            await adjustDzdBudget(-budgetContribution);
          }
          budgetReverted = true;
        }
      } else if (existing.status === 'canceled' && newStatus !== 'canceled') {
        if (!stockOwnedByPreorder) await adjustInventoryAndProductStock(existing.items || [], -1);
      }
    }

    try {
      const updatePayload: any = { status: newStatus };
      if (budgetReverted) {
        updatePayload.paid_amount = 0;
        updatePayload.payment_status = 'unpaid';
        updatePayload.payment_history = '[]';
      }
      await supabase.from('orders').update(updatePayload).eq('id', orderId);
    } catch(e) {}

    setOrders(prev => prev.map(o => {
      if (o.id === orderId) {
        if (budgetReverted) return { ...o, status: newStatus, paid_amount: 0, payment_status: 'unpaid', payment_history: [] };
        return { ...o, status: newStatus };
      }
      return o;
    }));
    showToast(`✓ Order #${orderId.slice(-6)} updated to ${newStatus}`);
  };

  const handleDeleteOrder = async (orderId: string) => {
    const existing = orders.find(o => o.id === orderId);
    if (existing) {
      if (existing.status !== 'canceled' && existing.source !== 'Pre-Order') {
        await adjustInventoryAndProductStock(existing.items || [], +1);
      }

      // Revert budget if the order had payments logged
      const currentPaid = Number(existing.paid_amount) || 0;
      if (currentPaid > 0) {
        const deliveryCost = Number(existing.deliveryCost || existing.delivery_cost) || 0;
        const budgetContribution = Math.max(0, currentPaid - deliveryCost);
        if (budgetContribution > 0) {
          await adjustDzdBudget(-budgetContribution);
        }
      }
    }

    try {
      await supabase.from('orders').delete().eq('id', orderId);
    } catch(e) {}

    setOrders(prev => prev.filter(o => o.id !== orderId));
    showToast("✓ Order deleted, stock restored.");
  };

  const handleEditOrderItems = async (orderId: string, newItems: any[]): Promise<{ subtotal: number; total: number }> => {
    const existing = orders.find(o => o.id === orderId);
    const newItemsArr = Array.isArray(newItems) ? newItems : [];

    const oldItems = Array.isArray(existing?.items) ? existing.items : [];
    if (!existing) return { subtotal: 0, total: 0 };

    const newSubtotal = newItemsArr.reduce((s, it) => {
      const lt = Number(it.lineTotal || it.line_total);
      if (lt > 0) return s + lt;
      const qty = Number(it.qty) || 1;
      const up = Number(it.unitPrice || it.unit_price || it.price) || 0;
      return s + qty * up;
    }, 0);
    const oldSubtotal = oldItems.reduce((s, it) => {
      const lt = Number(it.lineTotal || it.line_total);
      if (lt > 0) return s + lt;
      const qty = Number(it.qty) || 1;
      const up = Number(it.unitPrice || it.unit_price || it.price) || 0;
      return s + qty * up;
    }, 0);

    // Match lines by (productId | variant | flavor) and compute per-SKU qty deltas
    const keyOf = (it: any) =>
      `${String(it.productId || it.product_id || it.name || '').trim()}|${String(it.variant || it.variant_spec || '').trim()}|${String(it.flavor || '').trim()}`;
    const qtyByKey = (list: any[]) => {
      const m = new Map<string, number>();
      list.forEach(it => {
        const k = keyOf(it);
        m.set(k, (m.get(k) || 0) + (Number(it.qty) || 1));
      });
      return m;
    };
    const oldMap = qtyByKey(oldItems);
    const newMap = qtyByKey(newItemsArr);

    const restore: any[] = [];
    const deduct: any[] = [];
    new Set([...oldMap.keys(), ...newMap.keys()]).forEach(k => {
      const oldQ = oldMap.get(k) || 0;
      const newQ = newMap.get(k) || 0;
      if (newQ < oldQ) {
        const ref: any = oldItems.find(it => keyOf(it) === k) || {};
        restore.push({ productId: ref.productId || ref.product_id, name: ref.name || ref.product_name, variant: ref.variant, flavor: ref.flavor, qty: oldQ - newQ });
      } else if (newQ > oldQ) {
        const ref = newItemsArr.find(it => keyOf(it) === k) || {};
        deduct.push({ productId: ref.productId || ref.product_id, name: ref.name || ref.product_name, variant: ref.variant, flavor: ref.flavor, qty: newQ - oldQ });
      }
    });

    // Stock: canceled orders already released stock; edits only matter for active ones.
    // Pre-Order rows never move stock here — the pre-order owns its reservation.
    let stockSynced = true;
    if (existing.status !== 'canceled' && existing.source !== 'Pre-Order') {
      if (restore.length > 0) stockSynced = (await adjustInventoryAndProductStock(restore, +1)) && stockSynced;
      if (deduct.length > 0) stockSynced = (await adjustInventoryAndProductStock(deduct, -1)) && stockSynced;
    }

    // Recompute totals: keep delivery fee, POS discount and storefront promo as recorded
    const delCost = Number(existing.delivery_cost || existing.deliveryCost || 0);
    const promo = Number(existing.promoDiscount || (existing as any).promo_discount || 0);
    const posDiscount = Math.max(0, (Number(existing.subtotal) || 0) - (Number(existing.total) || 0));
    const src = String(existing.source || '').toLowerCase();
    let newTotal: number;
    if (src.includes('pos')) {
      newTotal = Math.max(0, newSubtotal - posDiscount);
    } else {
      newTotal = Math.max(0, newSubtotal + delCost - promo);
    }

    // Adjust paid amount and budget if overpaid
    let updatedPaidAmount = Number(existing.paid_amount) || 0;
    let budgetDelta = 0;
    let newPaymentStatus = existing.payment_status || 'unpaid';

    if (updatedPaidAmount > newTotal) {
      const oldContribution = Math.max(0, updatedPaidAmount - delCost);
      updatedPaidAmount = newTotal;
      const newContribution = Math.max(0, updatedPaidAmount - delCost);
      budgetDelta = newContribution - oldContribution; // Will be negative (refund)
    }

    if (updatedPaidAmount >= newTotal && newTotal > 0) {
      newPaymentStatus = 'paid';
    } else if (updatedPaidAmount > 0) {
      newPaymentStatus = 'partial';
    } else {
      newPaymentStatus = 'unpaid';
    }

    if (budgetDelta !== 0) {
      await adjustDzdBudget(budgetDelta);
    }

    try {
      await supabase.from('orders').update({ 
        items: newItemsArr, subtotal: newSubtotal, total: newTotal,
        paid_amount: updatedPaidAmount, payment_status: newPaymentStatus
      }).eq('id', orderId);
    } catch(e) {}

    setOrders(prev => prev.map(o => o.id === orderId ? { 
      ...o, items: newItemsArr, subtotal: newSubtotal, total: newTotal,
      paid_amount: updatedPaidAmount, payment_status: newPaymentStatus 
    } : o));

    if (!stockSynced) {
      showToast("⚠️ Order items saved, but some stock changes could NOT be applied — verify inventory!", 'error');
    } else {
      showToast(`✓ Order #${orderId.slice(-6)} items updated & stock adjusted!`);
    }

    return { subtotal: newSubtotal, total: newTotal };
  };

  const handleAddPosOrder = async (orderData: { items: any[]; subtotal: number; total: number; firstName: string; phone: string; address?: string; wilaya?: string; commune?: string; paymentStatus?: 'paid' | 'unpaid' }) => {
    const id = `POS-${Date.now()}`;
    const isUnpaid = orderData.paymentStatus === 'unpaid';

    const nameParts = (orderData.firstName || 'POS').trim().split(/\s+/).filter(Boolean);
    const address = (orderData.address || '').trim();
    const wilaya = (orderData.wilaya || '').trim();
    const commune = (orderData.commune || '').trim();
    const hasCustomerAddress = !!(address || wilaya || commune);

    const newOrder: Order = {
      id,
      source: 'POS',
      firstName: nameParts[0] || 'POS',
      lastName: nameParts.length > 1 ? nameParts.slice(1).join(' ') : '',
      phone: orderData.phone || '0000000000',
      address: hasCustomerAddress ? (address || 'Store Pickup') : 'Store Pickup',
      wilaya: hasCustomerAddress ? (wilaya || 'Alger') : 'Alger',
      commune: hasCustomerAddress ? (commune || 'Alger') : 'Alger',
      deliveryType: 'store',
      deliveryCost: 0,
      items: orderData.items || [],
      subtotal: orderData.subtotal || 0,
      total: orderData.total || 0,
      status: isUnpaid ? 'unpaid' : 'delivered',
      payment_status: isUnpaid ? 'unpaid' : 'paid',
      paid_amount: isUnpaid ? 0 : (orderData.total || 0),
      payment_history: isUnpaid ? [] : [{ date: new Date().toISOString(), amount: orderData.total || 0, added_to_budget: orderData.total || 0 }],
      date: new Date().toISOString()
    };

    // Deduct stock for POS order (runs for both paid and unpaid credit sales)
    const stockSynced = await adjustInventoryAndProductStock(newOrder.items || [], -1);

    // Add paid order to DZD Budget (Subtotal only, Option A math)
    let addedToBudget = 0;
    if (!isUnpaid && newOrder.total > 0) {
      addedToBudget = newOrder.total;
      if (addedToBudget > 0) {
        await adjustDzdBudget(addedToBudget);
      }
    }

    try {
      await supabase.from('orders').insert({
        id: newOrder.id,
        source: newOrder.source,
        first_name: newOrder.firstName,
        last_name: newOrder.lastName,
        phone: newOrder.phone,
        address: newOrder.address,
        wilaya: newOrder.wilaya,
        commune: newOrder.commune,
        delivery_type: newOrder.deliveryType,
        delivery_cost: newOrder.deliveryCost,
        items: newOrder.items,
        subtotal: newOrder.subtotal,
        total: newOrder.total,
        status: newOrder.status,
        payment_status: newOrder.payment_status,
        paid_amount: newOrder.paid_amount,
        payment_history: newOrder.payment_history,
        created_at: newOrder.date
      });
    } catch(e) {}

    if (!stockSynced) {
      showToast("⚠️ Sale recorded, but stock could NOT be deducted — verify inventory!", 'error');
    }

    setOrders(prev => [newOrder, ...prev]);
    if (isUnpaid) {
      showToast(`✓ Unpaid Sale recorded! Added to Unpaid & Credit tab.`, 'info');
    } else {
      showToast(`✓ POS Order #${id} recorded! ${addedToBudget.toLocaleString()} DA added to DZD Budget.`);
    }
  };

  const handleAddManualOrder = async (orderData: {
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
  }) => {
    const id = `MAN-${Date.now()}`;
    const fullName = (orderData.firstName || '').trim();
    const address = (orderData.address || '').trim();
    const wilaya = (orderData.wilaya || '').trim();
    const commune = (orderData.commune || '').trim();
    const deliveryCost = Math.max(0, Number(orderData.deliveryCost) || 0);
    const discount = Math.max(0, Number(orderData.discount) || 0);
    const subtotal = Math.max(0, Number(orderData.subtotal) || 0);
    const total = Math.max(0, Number(orderData.total) || 0);

    const newOrder: Order = {
      id,
      source: 'manual',
      firstName: fullName || 'Customer',
      lastName: '',
      phone: (orderData.phone || '').trim(),
      address,
      wilaya,
      commune,
      deliveryType: orderData.deliveryType || 'home',
      deliveryCost,
      items: orderData.items || [],
      subtotal,
      total,
      status: 'waiting',
      payment_status: 'unpaid',
      paid_amount: 0,
      payment_history: [],
      promoCode: '',
      promoDiscount: discount,
      date: new Date().toISOString(),
    };

    const stockSynced = await adjustInventoryAndProductStock(newOrder.items || [], -1);

    try {
      await supabase.from('orders').insert({
        id: newOrder.id,
        source: newOrder.source,
        first_name: newOrder.firstName,
        last_name: newOrder.lastName,
        phone: newOrder.phone,
        address: newOrder.address,
        wilaya: newOrder.wilaya,
        commune: newOrder.commune,
        delivery_type: newOrder.deliveryType,
        delivery_cost: newOrder.deliveryCost,
        items: newOrder.items,
        subtotal: newOrder.subtotal,
        total: newOrder.total,
        status: newOrder.status,
        payment_status: newOrder.payment_status,
        paid_amount: newOrder.paid_amount,
        payment_history: newOrder.payment_history,
        promo_code: newOrder.promoCode || '',
        promo_discount: newOrder.promoDiscount || 0,
        created_at: newOrder.date,
      });
    } catch (e) {
      console.error('Failed to insert manual order', e);
      throw e;
    }

    setOrders(prev => [newOrder, ...prev]);
    if (!stockSynced) {
      showToast('Order created, but stock could NOT be fully deducted — verify inventory.', 'error');
    } else {
      showToast(`Manual order #${id} created (waiting / unpaid).`, 'success');
    }
  };

  const handleLogPayment = async (orderId: string, amount: number, markFullyPaid: boolean = false) => {
    const target = orders.find(o => o.id === orderId);
    if (!target) return;

    const currentPaid = Number(target.paid_amount) || 0;
    const deliveryCost = Number(target.deliveryCost || target.delivery_cost) || 0;
    
    // Safely calculate totalAmount as fallback for legacy orders where 'total' might be missing
    let totalAmount = Number(target.total);
    if (!totalAmount && totalAmount !== 0) {
      const sub = Number(target.subtotal) || 0;
      const promoDisc = Number((target as any).promo_discount !== undefined ? (target as any).promo_discount : (target.promoDiscount || 0));
      totalAmount = Math.max(0, sub + deliveryCost - promoDisc);
    }
    
    let amountToPay = amount;
    if (markFullyPaid) {
      amountToPay = Math.max(0, totalAmount - currentPaid);
    }

    if (amountToPay <= 0 && currentPaid >= totalAmount) {
      showToast("Order is already fully paid", "info");
      return;
    }

    const newPaid = currentPaid + amountToPay;
    
    // Budget Math (Option A): Only add to budget if paid amount exceeds delivery cost.
    const prevBudgetContribution = Math.max(0, currentPaid - deliveryCost);
    const newBudgetContribution = Math.max(0, newPaid - deliveryCost);
    const budgetToAdd = newBudgetContribution - prevBudgetContribution;

    if (budgetToAdd > 0) {
      await adjustDzdBudget(budgetToAdd);
    }

    const newPaymentStatus: 'paid' | 'partial' | 'unpaid' = newPaid >= totalAmount ? 'paid' : (newPaid > 0 ? 'partial' : 'unpaid');
    
    // Safely parse payment history
    let history: any[] = [];
    if (typeof target.payment_history === 'string') {
      try { history = JSON.parse(target.payment_history); } catch(e) {}
    } else if (Array.isArray(target.payment_history)) {
      history = [...target.payment_history];
    }
    
    history.push({
      date: new Date().toISOString(),
      amount: amountToPay,
      added_to_budget: budgetToAdd
    });

    const isPosCredit = getSourceType(target.source) === 'pos' && (target.status === 'unpaid' || (target as any).is_unpaid === true);

    const updatePayload: any = {
      paid_amount: newPaid,
      payment_status: newPaymentStatus,
      payment_history: history
    };
    if (newPaymentStatus === 'paid' && isPosCredit) {
      updatePayload.status = 'delivered';
    }

    try {
      await supabase.from('orders').update(updatePayload).eq('id', orderId);
    } catch(e) {}

    setOrders(prev => prev.map(o => {
      if (o.id === orderId) {
        return {
          ...o,
          ...updatePayload
        };
      }
      return o;
    }));

    showToast(`✓ Payment of ${amountToPay.toLocaleString()} DA logged!`);
  };

  // ── PREORDER MUTATIONS ──
  // Per-line fulfillment helpers. A pre-order line holds `qty` ordered units, of
  // which `fulfilled_qty` have been handed over, for a total of `fulfilled_value`
  // DZD already credited to the DZD budget.
  const preorderItemQty = (it: any) => Math.max(1, Number(it?.qty) || 1);
  const preorderItemFulfilledQty = (it: any) => {
    const qty = preorderItemQty(it);
    const raw = Number(it?.fulfilled_qty ?? it?.fulfilledQty) || 0;
    return Math.min(qty, Math.max(0, raw));
  };
  const preorderItemFulfilledValue = (it: any) => {
    const explicit = Number(it?.fulfilled_value ?? it?.fulfilledValue);
    if (Number.isFinite(explicit) && explicit > 0) return explicit;
    const qty = preorderItemFulfilledQty(it);
    if (qty <= 0) return 0;
    return qty * (Number(it?.unit_price || it?.price) || 0);
  };
  const preorderCollectedTotal = (items: any[]) =>
    items.reduce((sum, it) => sum + preorderItemFulfilledValue(it), 0);

  const upsertPreorderOrderRow = async (orderFromPre: Order) => {
    try {
      await supabase.from('orders').upsert({
        id: orderFromPre.id,
        source: orderFromPre.source,
        first_name: orderFromPre.firstName,
        last_name: orderFromPre.lastName,
        phone: orderFromPre.phone,
        address: orderFromPre.address,
        wilaya: orderFromPre.wilaya,
        commune: orderFromPre.commune,
        delivery_type: orderFromPre.deliveryType,
        delivery_cost: orderFromPre.deliveryCost,
        items: orderFromPre.items,
        subtotal: orderFromPre.subtotal,
        total: orderFromPre.total,
        status: orderFromPre.status,
        payment_status: orderFromPre.payment_status,
        paid_amount: orderFromPre.paid_amount,
        created_at: orderFromPre.date
      }, { onConflict: 'id' });
    } catch(e) {}

    setOrders(prev => {
      const idx = prev.findIndex(o => o.id === orderFromPre.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = orderFromPre;
        return next;
      }
      return [orderFromPre, ...prev];
    });
  };

  // Itemless pre-orders (legacy) keep the old all-or-nothing behaviour.
  const createLegacyPreorderOrder = async (pre: PreOrder, items: any[]) => {
    const itemsForPre = items.filter(i => i.pre_order_id === pre.id);
    const totalAmt = Number(pre.total_amount) || itemsForPre.reduce(
      (sum, i) => sum + (Number(i.unit_price || i.price || 0) * (Number(i.qty) || 1)), 0
    );

    await upsertPreorderOrderRow({
      id: `ORD-PRE-${pre.id}`,
      source: 'Pre-Order',
      firstName: pre.customer_name || 'Pre-Order Customer',
      lastName: '',
      phone: pre.customer_phone || '',
      address: pre.notes || 'Fulfilled Pre-Order',
      wilaya: 'Alger',
      commune: 'Alger',
      deliveryType: 'store',
      deliveryCost: 0,
      items: itemsForPre.map(i => ({
        productId: i.product_id,
        name: i.product_name,
        variant: i.variant,
        flavor: i.flavor,
        qty: Number(i.qty) || 1,
        price: Number(i.unit_price || i.price) || 0
      })),
      subtotal: totalAmt,
      total: totalAmt,
      status: 'delivered',
      payment_status: 'paid',
      paid_amount: totalAmt,
      date: pre.date || new Date().toISOString()
    });
  };

  // Builds the Orders row mirrored from a pre-order: only the lines already
  // handed over are included, so a partial delivery shows up as a `shipping`
  // order whose total is exactly the money collected so far.
  const buildPreorderOrder = (pre: PreOrder, items: any[]): Order | null => {
    const lines = items
      .map(it => ({ it, qty: preorderItemFulfilledQty(it) }))
      .filter(x => x.qty > 0);

    if (lines.length === 0) return null;

    const totalAmt = Math.round(lines.reduce((sum, x) => sum + preorderItemFulfilledValue(x.it), 0));
    const allDone = items.length > 0 && items.every(it => preorderItemFulfilledQty(it) >= preorderItemQty(it));

    return {
      id: `ORD-PRE-${pre.id}`,
      source: 'Pre-Order',
      firstName: pre.customer_name || 'Pre-Order Customer',
      lastName: '',
      phone: pre.customer_phone || '',
      address: pre.notes || 'Fulfilled Pre-Order',
      wilaya: 'Alger',
      commune: 'Alger',
      deliveryType: 'store',
      deliveryCost: 0,
      items: lines.map(({ it, qty }) => {
        const value = preorderItemFulfilledValue(it);
        return {
          productId: it.product_id,
          name: it.product_name,
          variant: it.variant,
          flavor: it.flavor,
          qty,
          price: Math.round((value / qty) * 100) / 100
        };
      }),
      subtotal: totalAmt,
      total: totalAmt,
      status: allDone ? 'delivered' : 'shipping',
      payment_status: 'paid',
      paid_amount: totalAmt,
      date: pre.date || new Date().toISOString()
    };
  };

  const syncPreorderOrder = async (pre: PreOrder, itemsOverride?: any[]) => {
    const itemsForPre = (itemsOverride || preorderItems).filter(i => i.pre_order_id === pre.id);
    const orderFromPre = buildPreorderOrder(pre, itemsForPre);
    if (!orderFromPre) {
      await removeOrderForPreorder(pre.id);
      return;
    }
    await upsertPreorderOrderRow(orderFromPre);
  };

  // Writes line rows with their fulfillment columns. Falls back to the legacy
  // payload if the fulfillment migration has not been applied yet, so the
  // Pre-Orders tab keeps working instead of silently losing every line.
  const persistPreorderItems = async (preId: string, items: any[]): Promise<boolean> => {
    if (!items || items.length === 0) return true;

    const fullRows = items.map(it => ({
      id: it.id,
      pre_order_id: it.pre_order_id || preId,
      product_id: it.product_id || '',
      product_name: it.product_name || '',
      variant: it.variant || null,
      flavor: it.flavor || null,
      qty: Number(it.qty) || 1,
      unit_price: Number(it.unit_price ?? it.price) || 0,
      fulfilled_qty: Number(it.fulfilled_qty) || 0,
      fulfilled_value: Number(it.fulfilled_value) || 0,
      fulfilled_at: it.fulfilled_at || null
    }));

    let error: any = null;
    try {
      const res = await supabase.from('pre_order_items').upsert(fullRows, { onConflict: 'id' });
      error = res?.error || null;
    } catch(e: any) {
      error = e;
    }

    if (!error) return true;

    console.warn("pre_order_items fulfillment columns unavailable — run sql/pre_order_items_fulfillment.sql:", error?.message || error);
    try {
      const legacyRows = fullRows.map(({ unit_price, fulfilled_qty, fulfilled_value, fulfilled_at, ...rest }) => rest);
      const res = await supabase.from('pre_order_items').upsert(legacyRows, { onConflict: 'id' });
      if (res?.error) console.warn("pre_order_items save notice:", res.error.message || res.error);
    } catch(e: any) {
      console.warn("pre_order_items save notice:", e?.message || e);
    }
    return false;
  };

  const removeOrderForPreorder = async (preorderId: string) => {
    const orderId = `ORD-PRE-${preorderId}`;
    try {
      await supabase.from('orders').delete().eq('id', orderId);
    } catch(e) {}
    setOrders(prev => prev.filter(o => o.id !== orderId));
  };

  const handleSavePreorder = async (preorderData: Partial<PreOrder>, items: any[]) => {
    const preId = preorderData.id || `PRE-${Date.now()}`;
    const existing = preorders.find(p => p.id === preId);
    const existingItems = preorderItems.filter(i => i.pre_order_id === preId);
    const existingById = new Map(existingItems.map(i => [String(i.id || ''), i]));
    const requestedStatus: PreOrder['status'] = preorderData.status || 'pending';

    const newItems = items.map(itm => {
      const id = itm.id || `pre_item_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;
      const prev: any = existingById.get(String(id)) || {};
      const qty = Math.max(1, Number(itm.qty) || 1);
      const uPrice = Number(itm.unit_price ?? itm.price ?? prev.unit_price ?? prev.price) || 0;

      let fulfilledQty = Math.min(qty, Math.max(0, Number(itm.fulfilled_qty ?? prev.fulfilled_qty) || 0));
      let fulfilledValue = Math.max(0, Number(itm.fulfilled_value ?? prev.fulfilled_value) || 0);

      // The modal Status dropdown is still the "whole pre-order" switch.
      const wasFulfilled = existing?.status === 'fulfilled';
      const wasCancelled = existing?.status === 'cancelled';
      if (requestedStatus === 'fulfilled') {
        // Fulfil whatever is still outstanding; never re-price money already
        // collected in earlier batches (fulfilled_value stays exact).
        if (!wasFulfilled) {
          fulfilledValue = Math.round(fulfilledValue + Math.max(0, qty - fulfilledQty) * uPrice);
          fulfilledQty = qty;
        } else if (fulfilledQty > 0 && fulfilledValue <= 0) {
          fulfilledValue = Math.round(uPrice * fulfilledQty);
        }
      } else if (requestedStatus === 'cancelled') {
        fulfilledQty = 0;
        fulfilledValue = 0;
      } else if (requestedStatus === 'pending' && (wasFulfilled || wasCancelled)) {
        // Explicit reopen: drop the fulfillment and refund via the budget delta.
        fulfilledQty = 0;
        fulfilledValue = 0;
      } else if (fulfilledQty > 0 && fulfilledValue <= 0) {
        fulfilledValue = Math.round(uPrice * fulfilledQty);
      }

      return {
        ...prev,
        id,
        pre_order_id: preId,
        product_id: itm.product_id || itm.productId || prev.product_id || '',
        product_name: itm.product_name || itm.name || prev.product_name || '',
        variant: itm.variant || null,
        flavor: itm.flavor || null,
        qty,
        unit_price: uPrice,
        price: uPrice,
        fulfilled_qty: fulfilledQty,
        fulfilled_value: fulfilledValue,
        fulfilled_at: fulfilledQty > 0 ? (prev.fulfilled_at || new Date().toISOString()) : null
      };
    });

    const totalAmount = newItems.length > 0
      ? newItems.reduce((sum, i) => sum + (Number(i.unit_price) || 0) * (Number(i.qty) || 1), 0)
      : Number(preorderData.total_amount) || 0;

    let status: PreOrder['status'] = requestedStatus;
    if (requestedStatus === 'pending' && newItems.length > 0 &&
        newItems.every(i => Number(i.fulfilled_qty) >= Number(i.qty))) {
      status = 'fulfilled';
    }

    const newPreorder: PreOrder = {
      id: preId,
      customer_name: preorderData.customer_name || existing?.customer_name || 'Customer',
      customer_phone: preorderData.customer_phone ?? existing?.customer_phone ?? '',
      notes: preorderData.notes ?? existing?.notes ?? '',
      status,
      total_amount: Math.round(totalAmount),
      date: existing?.date || preorderData.date || new Date().toISOString()
    };

    // Stock rule: creating a pre-order reserves its units; removing/reducing
    // never gives stock back, and editing only reserves a net increase.
    const oldItemRows = existingItems;
    if (existing) {
      // Match by product identity, not line id — a removed line re-added with
      // the same product gets a new id but must not be deducted twice.
      const stockLineKey = (it: any) => [
        String(it.product_id || it.product_name || '').trim().toLowerCase(),
        String(it.variant || '').trim().toLowerCase(),
        String(it.flavor || '').trim().toLowerCase()
      ].join('|');
      const stockQtys = (rows: any[]) => {
        const map = new Map<string, { qty: number; sample: any }>();
        rows.forEach(r => {
          const key = stockLineKey(r);
          const cur = map.get(key) || { qty: 0, sample: r };
          cur.qty += Math.max(0, Number(r.qty) || 0);
          map.set(key, cur);
        });
        return map;
      };

      const oldQtys = stockQtys(oldItemRows);
      const newQtys = stockQtys(newItems);
      const increases = Array.from(newQtys.entries())
        .map(([, cur]) => ({ cur, delta: cur.qty - (oldQtys.get(stockLineKey(cur.sample))?.qty || 0) }))
        .filter(x => x.delta > 0)
        .map(({ cur, delta }) => ({ ...cur.sample, qty: delta }));

      if (increases.length > 0) await adjustInventoryAndProductStock(increases, -1);
    } else {
      await adjustInventoryAndProductStock(newItems, -1);
    }

    // Budget follows the money actually collected, not the ordered total.
    const oldCollected = newItems.length === 0
      ? (existing?.status === 'fulfilled' ? Math.round(Number(existing.total_amount) || 0) : 0)
      : Math.round(preorderCollectedTotal(oldItemRows));
    const newCollected = newItems.length === 0
      ? (status === 'fulfilled' ? Math.round(totalAmount) : 0)
      : Math.round(preorderCollectedTotal(newItems));
    const budgetDelta = newCollected - oldCollected;
    if (budgetDelta !== 0) await adjustDzdBudget(budgetDelta);

    setPreorders(prev => {
      const idx = prev.findIndex(p => p.id === preId);
      let next = [...prev];
      if (idx >= 0) next[idx] = newPreorder;
      else next = [newPreorder, ...prev];
      safeSetLocalStorage('bb_preorders_cache', JSON.stringify(next));
      return next;
    });

    setPreorderItems(prev => {
      const next = [
        ...prev.filter(i => i.pre_order_id !== preId),
        ...newItems
      ];
      safeSetLocalStorage('bb_preorder_items_cache', JSON.stringify(next));
      return next;
    });

    let persisted = true;
    try {
      const { error: preErr } = await supabase.from('pre_orders').upsert({
        id: newPreorder.id,
        customer_name: newPreorder.customer_name,
        customer_phone: newPreorder.customer_phone,
        notes: newPreorder.notes,
        status: newPreorder.status,
        total_amount: newPreorder.total_amount,
        date: newPreorder.date
      }, { onConflict: 'id' });

      if (preErr) console.warn("pre_orders save notice:", preErr.message || preErr);

      // Keep item ids stable so per-line fulfillment survives edits; only the
      // rows the user removed are deleted.
      const keptIds = new Set(newItems.map(i => String(i.id)));
      const removedIds = existingItems
        .filter(i => i.id && !keptIds.has(String(i.id)))
        .map(i => i.id as string);
      if (removedIds.length > 0) {
        await supabase.from('pre_order_items').delete().in('id', removedIds);
      }
      persisted = await persistPreorderItems(preId, newItems);
    } catch(e: any) {
      console.warn("handleSavePreorder notice:", e.message || e);
    }

    // Mirror the fulfilled part into the Orders tab.
    if (newItems.length === 0) {
      if (status === 'fulfilled') await createLegacyPreorderOrder(newPreorder, []);
      else await removeOrderForPreorder(preId);
    } else {
      await syncPreorderOrder(newPreorder, newItems);
    }

    if (!persisted && newItems.some(i => Number(i.fulfilled_qty) > 0)) {
      showToast('⚠️ Pre-order saved, but fulfillment could not be stored — run sql/pre_order_items_fulfillment.sql in Supabase.', 'error');
    } else {
      showToast(`✓ Pre-order #${preId} saved successfully!`);
    }
  };

  // Fulfills (part of) one line at the price it was actually sold at and credits
  // that amount straight to the DZD budget.
  const handleFulfillPreorderItem = async (
    preorderId: string,
    item: any,
    fulfillQty: number,
    soldPrice: number
  ): Promise<{ ok: boolean; item?: any; collected?: number; autoFulfilled?: boolean }> => {
    const pre = preorders.find(p => p.id === preorderId);
    const itemId = String(item?.id || '');
    const stored: any = preorderItems.find(i => String(i.id) === itemId) || null;

    if (!pre || !itemId || !stored) {
      showToast('Save the pre-order first, then fulfill its lines.', 'error');
      return { ok: false };
    }

    const lineQty = Math.max(1, Number(item.qty ?? stored.qty) || 1);
    const alreadyQty = preorderItemFulfilledQty(stored);
    const alreadyValue = preorderItemFulfilledValue(stored);
    const price = Math.max(0, Number(soldPrice) || 0);
    const remaining = Math.max(0, lineQty - alreadyQty);
    const qtyToFulfill = Math.min(remaining, Math.max(0, Math.floor(Number(fulfillQty) || 0)));

    if (qtyToFulfill <= 0) {
      showToast('Nothing left to fulfill on this line.', 'error');
      return { ok: false };
    }
    if (price <= 0) {
      showToast('Enter the price you sold this line for first.', 'error');
      return { ok: false };
    }

    const delta = Math.round(price * qtyToFulfill);
    const nowIso = new Date().toISOString();
    const updatedItem = {
      ...stored,
      product_id: item.product_id ?? stored.product_id ?? '',
      product_name: item.product_name ?? stored.product_name ?? '',
      variant: item.variant ?? stored.variant ?? null,
      flavor: item.flavor ?? stored.flavor ?? null,
      qty: lineQty,
      unit_price: price,
      price,
      fulfilled_qty: alreadyQty + qtyToFulfill,
      fulfilled_value: Math.round(alreadyValue + delta),
      fulfilled_at: nowIso
    };

    const persistedOk = await persistPreorderItems(preorderId, [updatedItem]);
    if (!persistedOk) {
      showToast('✗ Fulfillment not saved — run sql/pre_order_items_fulfillment.sql in Supabase, then retry.', 'error');
      return { ok: false };
    }

    await adjustDzdBudget(+delta);

    const siblings = preorderItems.filter(i => i.pre_order_id === preorderId && String(i.id) !== itemId);
    const nextItems = [...siblings, updatedItem];
    const allDone = nextItems.length > 0 &&
      nextItems.every(i => preorderItemFulfilledQty(i) >= preorderItemQty(i));

    let nextPre: PreOrder = pre;
    if (allDone && pre.status !== 'fulfilled' && pre.status !== 'cancelled') {
      nextPre = { ...pre, status: 'fulfilled' };
      try {
        await supabase.from('pre_orders').update({ status: 'fulfilled' }).eq('id', preorderId);
      } catch(e) {}
      setPreorders(prev => {
        const next = prev.map(p => p.id === preorderId ? { ...p, status: 'fulfilled' as const } : p);
        safeSetLocalStorage('bb_preorders_cache', JSON.stringify(next));
        return next;
      });
    }

    setPreorderItems(prev => {
      const next = prev.map(i => String(i.id) === itemId ? updatedItem : i);
      safeSetLocalStorage('bb_preorder_items_cache', JSON.stringify(next));
      return next;
    });

    await syncPreorderOrder(nextPre, nextItems);

    showToast(`✓ ${qtyToFulfill} × ${updatedItem.product_name || 'line'} fulfilled — +${delta.toLocaleString()} DA to DZD budget`);
    return { ok: true, item: updatedItem, collected: delta, autoFulfilled: nextPre.status === 'fulfilled' };
  };

  // Undoes a line's fulfillment and pulls its collected amount back out of the budget.
  const handleUnfulfillPreorderItem = async (preorderId: string, itemId: string): Promise<boolean> => {
    const pre = preorders.find(p => p.id === preorderId);
    const stored: any = preorderItems.find(i => String(i.id) === String(itemId));
    if (!pre || !stored) return false;

    const collected = Math.round(preorderItemFulfilledValue(stored));
    if (preorderItemFulfilledQty(stored) <= 0 && collected <= 0) return false;

    const updatedItem = { ...stored, fulfilled_qty: 0, fulfilled_value: 0, fulfilled_at: null };
    const persistedOk = await persistPreorderItems(preorderId, [updatedItem]);
    if (!persistedOk) {
      showToast('✗ Could not save the unfulfillment — check the Supabase migration.', 'error');
      return false;
    }

    if (collected > 0) await adjustDzdBudget(-collected);

    const nextItems = preorderItems.map(i => String(i.id) === String(itemId) ? updatedItem : i);

    let nextPre: PreOrder = pre;
    if (pre.status === 'fulfilled') {
      nextPre = { ...pre, status: 'pending' };
      try {
        await supabase.from('pre_orders').update({ status: 'pending' }).eq('id', preorderId);
      } catch(e) {}
      setPreorders(prev => {
        const next = prev.map(p => p.id === preorderId ? { ...p, status: 'pending' as const } : p);
        safeSetLocalStorage('bb_preorders_cache', JSON.stringify(next));
        return next;
      });
    }

    setPreorderItems(prev => {
      const next = prev.map(i => String(i.id) === String(itemId) ? updatedItem : i);
      safeSetLocalStorage('bb_preorder_items_cache', JSON.stringify(next));
      return next;
    });

    await syncPreorderOrder(nextPre, nextItems);

    showToast(`✓ Line unfulfilled — ${collected.toLocaleString()} DA removed from DZD budget`);
    return true;
  };

  const handleTogglePreorderStatus = async (preorderId: string, currentStatus: PreOrder['status']) => {
    const targetPre = preorders.find(p => p.id === preorderId);
    if (!targetPre) return;
    const itemsForPre = preorderItems.filter(i => i.pre_order_id === preorderId);

    // ── Reopen: pull every fulfilled line (and its money) back ──
    if (currentStatus === 'fulfilled') {
      const collected = Math.round(preorderCollectedTotal(itemsForPre)) ||
        (itemsForPre.length === 0 ? Math.round(Number(targetPre.total_amount) || 0) : 0);
      const nextItems = itemsForPre.map(i => ({ ...i, fulfilled_qty: 0, fulfilled_value: 0, fulfilled_at: null }));
      if (nextItems.length > 0 && !(await persistPreorderItems(preorderId, nextItems))) {
        showToast('✗ Could not reopen — run sql/pre_order_items_fulfillment.sql in Supabase, then retry.', 'error');
        return;
      }
      if (collected > 0) await adjustDzdBudget(-collected);

      try {
        await supabase.from('pre_orders').update({ status: 'pending' }).eq('id', preorderId);
      } catch(e) {}
      setPreorders(prev => {
        const next = prev.map(p => p.id === preorderId ? { ...p, status: 'pending' as const } : p);
        safeSetLocalStorage('bb_preorders_cache', JSON.stringify(next));
        return next;
      });
      setPreorderItems(prev => {
        const next = prev.map(i => i.pre_order_id === preorderId ? { ...i, fulfilled_qty: 0, fulfilled_value: 0, fulfilled_at: undefined } : i);
        safeSetLocalStorage('bb_preorder_items_cache', JSON.stringify(next));
        return next;
      });
      await removeOrderForPreorder(preorderId);
      showToast(`✓ Pre-order reopened — ${collected.toLocaleString()} DA removed from DZD budget`);
      return;
    }

    // ── Itemless legacy pre-order: keep the old all-or-nothing behaviour ──
    if (itemsForPre.length === 0) {
      const legacyTotal = Math.round(Number(targetPre.total_amount) || 0);
      if (legacyTotal > 0) await adjustDzdBudget(+legacyTotal);
      try {
        await supabase.from('pre_orders').update({ status: 'fulfilled' }).eq('id', preorderId);
      } catch(e) {}
      const nextPre: PreOrder = { ...targetPre, status: 'fulfilled' };
      setPreorders(prev => {
        const next = prev.map(p => p.id === preorderId ? { ...p, status: 'fulfilled' as const } : p);
        safeSetLocalStorage('bb_preorders_cache', JSON.stringify(next));
        return next;
      });
      await createLegacyPreorderOrder(nextPre, []);
      showToast(`✓ Pre-order fulfilled — +${legacyTotal.toLocaleString()} DA to DZD budget`);
      return;
    }

    // ── Fulfill whatever is still outstanding, at each line's sold price ──
    const nextItems = itemsForPre.map(i => {
      const qty = preorderItemQty(i);
      const price = Number(i.unit_price || i.price) || 0;
      const alreadyQty = preorderItemFulfilledQty(i);
      if (alreadyQty >= qty) return i;
      return {
        ...i,
        unit_price: price,
        price,
        fulfilled_qty: qty,
        fulfilled_value: Math.round(preorderItemFulfilledValue(i) + (qty - alreadyQty) * price),
        fulfilled_at: new Date().toISOString()
      };
    });
    const delta = Math.round(preorderCollectedTotal(nextItems) - preorderCollectedTotal(itemsForPre));

    if (!(await persistPreorderItems(preorderId, nextItems))) {
      showToast('✗ Fulfillment not saved — run sql/pre_order_items_fulfillment.sql in Supabase, then retry.', 'error');
      return;
    }
    if (delta > 0) await adjustDzdBudget(+delta);

    const nextPre: PreOrder = { ...targetPre, status: 'fulfilled' };
    try {
      await supabase.from('pre_orders').update({ status: 'fulfilled' }).eq('id', preorderId);
    } catch(e) {}

    setPreorders(prev => {
      const next = prev.map(p => p.id === preorderId ? { ...p, status: 'fulfilled' as const } : p);
      safeSetLocalStorage('bb_preorders_cache', JSON.stringify(next));
      return next;
    });
    setPreorderItems(prev => {
      const next = prev.map(i => i.pre_order_id === preorderId ? (nextItems.find(n => n.id === i.id) || i) : i);
      safeSetLocalStorage('bb_preorder_items_cache', JSON.stringify(next));
      return next;
    });

    await syncPreorderOrder(nextPre, nextItems);
    showToast(`✓ Pre-order fulfilled — +${delta.toLocaleString()} DA to DZD budget`);
  };

  const handleDeletePreorder = async (preorderId: string) => {
    const targetPre = preorders.find(p => p.id === preorderId);
    const itemsForPre = preorderItems.filter(i => i.pre_order_id === preorderId);

    // Refund only what was actually collected for this pre-order.
    let collected = Math.round(preorderCollectedTotal(itemsForPre));
    if (itemsForPre.length === 0 && targetPre?.status === 'fulfilled') {
      collected += Math.round(Number(targetPre.total_amount) || 0);
    }
    if (collected > 0) await adjustDzdBudget(-collected);
    await removeOrderForPreorder(preorderId);

    // Stock is reserved once at creation and never returned: deleting a
    // pre-order (like removing a line from it) must not increase inventory.

    try {
      await supabase.from('pre_order_items').delete().eq('pre_order_id', preorderId);
      await supabase.from('pre_orders').delete().eq('id', preorderId);
    } catch(e) {}

    setPreorders(prev => {
      const next = prev.filter(p => p.id !== preorderId);
      safeSetLocalStorage('bb_preorders_cache', JSON.stringify(next));
      return next;
    });
    setPreorderItems(prev => {
      const next = prev.filter(i => i.pre_order_id !== preorderId);
      safeSetLocalStorage('bb_preorder_items_cache', JSON.stringify(next));
      return next;
    });
    showToast("✓ Pre-order deleted!");
  };

  // ── EXPENSES MUTATIONS ──
  const handleAddExpense = async (exp: Partial<Expense>) => {
    const newExp: Expense = {
      id: `exp_${Date.now()}`,
      category: exp.category || 'General',
      description: exp.description || '',
      amount: Number(exp.amount) || 0,
      currency: exp.currency || 'DZD',
      date: exp.date || new Date().toISOString().split('T')[0]
    };

    // Deduct expense amount from the corresponding budget (DZD or EUR)
    if (newExp.amount > 0) {
      await adjustBudget(newExp.currency, -newExp.amount);
    }

    try {
      await supabase.from('expenses').insert(newExp);
    } catch(e) {}

    setExpenses(prev => [newExp, ...prev]);
    showToast(`✓ Expense of ${newExp.currency === 'EUR' ? '€ ' : ''}${newExp.amount.toLocaleString()} ${newExp.currency === 'DZD' ? 'DA' : ''} recorded & deducted from ${newExp.currency} Budget!`);
  };

  const handleDeleteExpense = async (id: string) => {
    const existing = expenses.find(x => x.id === id);
    if (existing && existing.amount > 0) {
      // Refund expense amount back to the corresponding budget (DZD or EUR)
      await adjustBudget(existing.currency, +existing.amount);
    }

    try {
      await supabase.from('expenses').delete().eq('id', id);
    } catch(e) {}

    setExpenses(prev => prev.filter(x => x.id !== id));
    showToast("✓ Expense deleted & budget restored!");
  };

  // ── SETTINGS MUTATIONS ──
  const handleSaveSettings = async (newSet: AppSettings) => {
    setSettings(newSet);
    try {
      await supabase.from('settings').upsert([
        { key: 'budget_dzd', value: newSet.budget_dzd },
        { key: 'budget_eur', value: newSet.budget_eur },
        { key: 'budget_rate', value: newSet.budget_rate }
      ]);
    } catch(e) {}
    showToast("✓ Settings updated successfully!");
  };

  const handleSaveHomeNewArrivals = async (ids: string[]) => {
    const value = JSON.stringify(ids.slice(0, 12));
    setSettings((prev) => ({ ...prev, home_new_arrivals_ids: value }));
    try {
      await supabase.from('settings').upsert([{ key: 'home_new_arrivals_ids', value }]);
      showToast('✓ Home New Arrivals selection saved!');
    } catch (e) {
      console.error('Failed to save home new arrivals:', e);
      showToast('Failed to save New Arrivals selection', 'error');
    }
  };

  // ── NOTES MUTATIONS ──
  const handleSaveNote = async (content: string) => {
    const payload: Note = {
      id: 'main',
      content,
      updated_at: new Date().toISOString(),
      updated_by: localStorage.getItem('bb_admin_name') || localStorage.getItem('bb_admin_auth') || null,
    };
    setNote(payload);
    try {
      const { error } = await supabase.from('notes').upsert(payload);
      if (error) throw error;
      showToast('✓ Note saved successfully!');
    } catch (e) {
      console.error('Failed to save note:', e);
      showToast('Failed to save note. Please try again.', 'error');
    }
  };

  // ── POPUP MUTATIONS ──
  const handleSavePopup = async (popup: Popup) => {
    const now = new Date().toISOString();
    const payload = {
      id: popup.id,
      enabled: !!popup.enabled,
      title_en: popup.title_en || '',
      title_fr: popup.title_fr || '',
      title_ar: popup.title_ar || '',
      body_en: popup.body_en || '',
      body_fr: popup.body_fr || '',
      body_ar: popup.body_ar || '',
      image_url: popup.image_url || '',
      cta_text_en: popup.cta_text_en || '',
      cta_text_fr: popup.cta_text_fr || '',
      cta_text_ar: popup.cta_text_ar || '',
      cta_url: popup.cta_url || '',
      display_pages: popup.display_pages || 'all',
      dismiss_mode: popup.dismiss_mode || 'session',
      priority: Number(popup.priority) || 0,
      start_at: popup.start_at || null,
      end_at: popup.end_at || null,
      created_at: popup.created_at || now,
      updated_at: now,
    };

    try {
      const { error } = await supabase.from('popups').upsert(payload);
      if (error) throw error;
      const saved: Popup = { ...popup, ...payload } as Popup;
      setPopups(prev => {
        const exists = prev.some(p => p.id === saved.id);
        const next = exists ? prev.map(p => p.id === saved.id ? saved : p) : [saved, ...prev];
        return next.sort((a, b) => (Number(b.priority) || 0) - (Number(a.priority) || 0) || String(b.created_at || '').localeCompare(String(a.created_at || '')));
      });
      showToast('✓ Popup saved successfully!');
    } catch (e) {
      console.error('Failed to save popup:', e);
      showToast('Failed to save popup. Please try again.', 'error');
      throw e;
    }
  };

  const handleDeletePopup = async (id: string) => {
    try {
      const { error } = await supabase.from('popups').delete().eq('id', id);
      if (error) throw error;
      setPopups(prev => prev.filter(p => p.id !== id));
      showToast('✓ Popup deleted successfully!');
    } catch (e) {
      console.error('Failed to delete popup:', e);
      showToast('Failed to delete popup. Please try again.', 'error');
      throw e;
    }
  };

  // ── Global search results ──
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    const results: { type: string; title: string; sub: string; tab: string }[] = [];

    // Search orders
    orders.filter(o => {
      const name = `${o.first_name || o.firstName || ''} ${o.last_name || o.lastName || ''}`.trim().toLowerCase();
      const phone = (o.phone || '').toLowerCase();
      return name.includes(q) || phone.includes(q) || String(o.id).toLowerCase().includes(q);
    }).slice(0, 5).forEach(o => {
      const name = `${o.first_name || o.firstName || ''} ${o.last_name || o.lastName || ''}`.trim() || '—';
      results.push({ type: 'order', title: name, sub: `${o.status} · ${Number(o.total || 0).toLocaleString('fr-DZ')} DA`, tab: 'orders' });
    });

    // Search products
    products.filter(p => p.name.toLowerCase().includes(q) || (p.brand || '').toLowerCase().includes(q)).slice(0, 4).forEach(p => {
      results.push({ type: 'product', title: `${p.brand ? p.brand + ' ' : ''}${p.name}`, sub: `${p.status} · ${(p.variants || []).length} variants`, tab: 'products' });
    });

    // Search customers
    customers.filter(c => {
      const name = `${c.first_name || ''} ${c.last_name || ''} ${c.name || ''}`.trim().toLowerCase();
      return name.includes(q) || (c.phone || '').includes(q);
    }).slice(0, 4).forEach(c => {
      const name = `${c.first_name || ''} ${c.last_name || ''} ${c.name || ''}`.trim() || '—';
      results.push({ type: 'customer', title: name, sub: `${c.phone || ''} · ${c.wilaya || ''}`, tab: 'customers' });
    });

    return results.slice(0, 10);
  }, [searchQuery, orders, products, customers]);

  const unpaidCount = useMemo(() => {
    // Rely purely on the shared fallback logic
    return orders.filter(o => {
      const pm = getDerivedPaymentStatus(o);
      const isPos = getSourceType(o.source) === 'pos';
      return isPos && (pm === 'partial' || (pm === 'unpaid' && (o.total || 0) > 0));
    }).length;
  }, [orders]);

  // ── RENDER: session check loading screen ──
  if (isSessionChecking) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 bg-red-700 rounded-2xl flex items-center justify-center font-black text-xl text-white shadow-lg">
            B
          </div>
          <div className="flex items-center gap-2 text-slate-400 text-sm font-medium">
            <span className="w-2 h-2 rounded-full bg-red-600 animate-ping"></span>
            <span>Checking session...</span>
          </div>
        </div>
      </div>
    );
  }

  // ── RENDER SUPABASE LOGIN SCREEN IF NOT AUTHENTICATED ──
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4 font-sans antialiased">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl space-y-6">
          {/* Logo & Header */}
          <div className="text-center space-y-2">
            <div className="w-12 h-12 bg-red-700 rounded-2xl mx-auto flex items-center justify-center font-black text-xl text-white shadow-lg shadow-red-900/30">
              B
            </div>
            <h1 className="text-2xl font-black tracking-tight text-white">BYBENS ADMIN</h1>
            <p className="text-xs text-slate-400 font-medium">Sign in to access the management portal</p>
            <p className="text-[11px] text-slate-500">Use <span className="text-slate-300 font-mono">admin@bybens.com</span> or your registered email</p>
          </div>

          {/* Error Message */}
          {authErrorMsg && (
            <div className="bg-rose-950/80 border border-rose-800 text-rose-200 text-xs font-semibold p-3.5 rounded-2xl text-center animate-in fade-in">
              {authErrorMsg}
            </div>
          )}

          {/* Form */}
          <form onSubmit={handleLoginSubmit} className="space-y-4 text-xs">
            <div>
              <label className="font-bold text-slate-300 block mb-1.5">Email Address</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                <input
                  type="email"
                  required
                  placeholder="admin@bybens.com"
                  value={loginEmailInput}
                  onChange={(e) => setLoginEmailInput(e.target.value)}
                  className="w-full bg-slate-800/80 border border-slate-700/80 rounded-xl pl-10 pr-4 py-3 text-white font-medium focus:outline-none focus:ring-2 focus:ring-red-600/50"
                />
              </div>
            </div>

            <div>
              <label className="font-bold text-slate-300 block mb-1.5">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={loginPasswordInput}
                  onChange={(e) => setLoginPasswordInput(e.target.value)}
                  className="w-full bg-slate-800/80 border border-slate-700/80 rounded-xl pl-10 pr-4 py-3 text-white font-medium focus:outline-none focus:ring-2 focus:ring-red-600/50"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isAuthSubmitting}
              className="w-full bg-red-700 hover:bg-red-800 text-white font-bold py-3.5 rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 text-xs uppercase tracking-wider disabled:opacity-50"
            >
              {isAuthSubmitting ? (
                <span>Signing in...</span>
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          <div className="text-center text-[10px] text-slate-500 pt-2 flex items-center justify-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            <span>Supabase Authenticated Access</span>
          </div>
        </div>
      </div>
    );
  }

  const handleSaveCustomer = async (cust: Customer, prevPhone?: string) => {
    setCustomers(prev => {
      const next = [...prev];
      const idx = next.findIndex(c => c.phone === cust.phone || (c.id && c.id === cust.id));
      if (idx >= 0) next[idx] = cust;
      else next.push(cust);
      safeSetLocalStorage('bb_customers_cache', JSON.stringify(next));
      return next;
    });

    if (prevPhone && prevPhone !== (cust.phone || '')) {
      try {
        await supabase.from('orders').update({ phone: cust.phone }).eq('phone', prevPhone);
      } catch(e) {}
      setOrders(prev => prev.map(o => (o.phone === prevPhone ? { ...o, phone: cust.phone } : o)));
    }

    try {
      await supabase.from('customers').upsert({
        id: cust.id,
        name: cust.name,
        first_name: cust.first_name,
        last_name: cust.last_name,
        phone: cust.phone,
        address: cust.address,
        group_type: cust.group
      }, { onConflict: 'id' });
    } catch(e) {}
  };

  const handleDeleteCustomer = async (id: string) => {
    setCustomers(prev => prev.filter(c => c.id !== id));
    try {
      await supabase.from('customers').delete().eq('id', id);
    } catch(e) {}
  };

  return (
    <div className="min-h-[100dvh] h-[100dvh] bg-slate-50 flex flex-col font-sans antialiased text-slate-900 overflow-hidden">
      {/* Toast Notifications */}
      <div className="fixed top-3 left-3 right-3 sm:top-4 sm:left-auto sm:right-4 z-50 flex flex-col gap-2 pointer-events-none sm:max-w-sm sm:w-full">
        {toasts.map(toast => (
          <div
            key={toast.id}
            onClick={() => dismissToast(toast.id)}
            className={`pointer-events-auto p-3.5 sm:p-4 rounded-xl shadow-lg border text-xs font-bold flex items-center justify-between gap-3 cursor-pointer transition-all animate-in fade-in slide-in-from-top-2 ${
              toast.type === 'error'
                ? 'bg-rose-900 text-white border-rose-800'
                : toast.type === 'info'
                ? 'bg-slate-900 text-white border-slate-800'
                : 'bg-emerald-900 text-white border-emerald-800'
            }`}
          >
            <span className="min-w-0 break-words">{toast.message}</span>
            <span className="opacity-60 text-[10px] shrink-0">✕</span>
          </div>
        ))}
      </div>

      {/* Main Layout Grid */}
      <div className="flex-1 flex overflow-hidden relative">
        <Sidebar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          isCollapsed={isSidebarCollapsed}
          setIsCollapsed={setIsSidebarCollapsed}
          adminEmail={adminEmail}
          onLogout={handleLogout}
          unpaidCount={unpaidCount}
          isMobileOpen={isMobileMenuOpen}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
        />

        {/* Content View Container */}
        <main className="flex-1 overflow-y-auto pb-[calc(5.75rem+env(safe-area-inset-bottom))] md:pb-8">
          {/* Top bar: notification bell + search */}
          <div className="sticky top-0 z-30 bg-slate-50/90 backdrop-blur-md border-b border-slate-200/60 px-3 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-2 print:hidden">
            {/* Mobile Hamburger Menu Button */}
            <button
              onClick={() => setIsMobileMenuOpen(true)}
              className="p-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 md:hidden flex items-center justify-center hover:bg-slate-100 transition-colors shrink-0 min-h-10 min-w-10"
              title="Open Navigation Menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-1.5 sm:gap-2 ml-auto min-w-0">
              {/* Budget Counter Pill (EUR & DZD) */}
              <button
                onClick={() => setIsBudgetModalOpen(true)}
                className="flex items-center gap-1 sm:gap-2 px-2 sm:px-3 py-2 bg-slate-900 text-white rounded-xl border border-slate-700/80 hover:border-emerald-500/80 shadow-xs hover:shadow-md transition-all cursor-pointer group text-[11px] sm:text-xs shrink min-w-0 max-w-[180px] sm:max-w-none"
                title="Click to view/manage budget balances or convert DZD to EUR"
              >
                <div className="flex items-center gap-1 font-black min-w-0">
                  <span className="text-emerald-400 shrink-0">€</span>
                  <span className="font-extrabold text-white tracking-tight truncate">
                    {Number(settings.budget_eur || 0).toLocaleString('fr-DZ')}
                  </span>
                </div>
                <div className="h-3 w-px bg-slate-700 mx-0.5 shrink-0" />
                <div className="flex items-center gap-1 font-black min-w-0">
                  <span className="text-amber-400 shrink-0">DA</span>
                  <span className="font-extrabold text-slate-200 tracking-tight truncate">
                    {Number(settings.budget_dzd || 0).toLocaleString('fr-DZ')}
                  </span>
                </div>
                <RefreshCw className="w-3 h-3 text-slate-400 group-hover:text-emerald-400 group-hover:rotate-180 transition-all duration-500 ml-0.5 shrink-0 hidden sm:block" />
              </button>

              {/* Quick Link to Storefront */}
              <a
                href="/"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/80 hover:border-emerald-300 rounded-xl font-bold text-xs transition-all shrink-0 active:scale-95 shadow-2xs group min-h-10"
                title="Open live customer storefront website"
              >
                <Globe className="w-3.5 h-3.5 text-emerald-600 group-hover:rotate-12 transition-transform" />
                <span className="hidden sm:inline">Storefront</span>
                <ExternalLink className="w-3 h-3 text-emerald-600/70 hidden sm:inline" />
              </a>

              {/* Global Search Trigger */}
              <button
                onClick={() => setSearchOpen(true)}
                className="flex items-center gap-2 text-xs text-slate-400 bg-white border border-slate-200 rounded-xl p-2.5 sm:px-3 sm:py-2 hover:shadow-sm hover:border-slate-300 transition-all min-w-10 min-h-10 sm:w-48 text-left justify-center sm:justify-start shrink-0"
                title="Search..."
              >
                <Search className="w-3.5 h-3.5 shrink-0 text-slate-500" />
                <span className="hidden sm:inline">Search...</span>
                <kbd className="ml-auto text-[9px] bg-slate-100 text-slate-400 px-1.5 py-0.5 rounded font-mono hidden sm:inline">/</kbd>
              </button>

              {/* Notification Bell */}
              <div className="relative shrink-0">
                <button
                  onClick={() => setNotifOpen(v => !v)}
                  className="relative p-2.5 rounded-xl bg-white border border-slate-200 hover:shadow-sm transition-all flex items-center justify-center min-h-10 min-w-10"
                >
                  <Bell className="w-4 h-4 text-slate-600" />
                  {orders.filter(o => o.status === 'waiting').length > 0 && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 text-white text-[9px] font-black rounded-full flex items-center justify-center">
                      {Math.min(orders.filter(o => o.status === 'waiting').length, 9)}
                    </span>
                  )}
                </button>
                {/* Notification Dropdown */}
                {notifOpen && (
                  <div className="absolute right-0 top-full mt-2 w-[min(20rem,calc(100vw-1.5rem))] bg-white border border-slate-200 rounded-2xl shadow-xl z-50 overflow-hidden">
                    <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-3">
                      <span className="font-bold text-sm text-slate-900">Notifications</span>
                      <button onClick={() => setNotifOpen(false)} className="p-1 rounded-lg hover:bg-slate-100"><X className="w-4 h-4 text-slate-400" /></button>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-slate-50">
                      {orders.filter(o => o.status === 'waiting').length === 0 ? (
                        <div className="p-4 text-xs text-slate-400 text-center">No pending orders</div>
                      ) : orders.filter(o => o.status === 'waiting').slice(0, 8).map(o => (
                        <div key={o.id} onClick={() => { setActiveTab('orders'); setNotifOpen(false); }} className="p-3 hover:bg-slate-50 cursor-pointer transition-colors">
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 bg-amber-100 rounded-lg flex items-center justify-center shrink-0"><Package className="w-3.5 h-3.5 text-amber-600" /></div>
                            <div className="flex-1 min-w-0">
                              <div className="text-xs font-semibold text-slate-900 truncate">
                                {`${o.first_name || o.firstName || ''} ${o.last_name || o.lastName || ''}`.trim() || '—'}
                              </div>
                              <div className="text-[10px] text-slate-400">{Number(o.total || 0).toLocaleString('fr-DZ')} DA · Waiting</div>
                            </div>
                          </div>
                        </div>
                      ))}
                      {inventoryItems.filter(i => i.type !== 'snack' && i.type !== 'wholesale' && (Number(i.stock) || 0) <= 2).slice(0, 5).map(i => (
                        <div key={`stock-${i.id}`} onClick={() => { setActiveTab('inventory'); setNotifOpen(false); }} className="p-3 hover:bg-slate-50 cursor-pointer transition-colors">
                          <div className="flex items-center gap-2">
                            <div className="w-7 h-7 bg-red-100 rounded-lg flex items-center justify-center shrink-0"><span className="text-sm">⚠️</span></div>
                            <div className="flex-1 min-w-0">
                              <div className="text-xs font-semibold text-slate-900 truncate">{i.name}</div>
                              <div className="text-[10px] text-slate-400">Low stock: {i.stock} units</div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="p-3 border-t border-slate-100">
                      <button onClick={() => { setActiveTab('dashboard'); setNotifOpen(false); }} className="text-xs font-bold text-red-700 hover:text-red-800 w-full text-center">View all on Dashboard →</button>
                    </div>
                  </div>
                )}
              </div>

              {/* Sign Out Button (Top Right Near Bell) */}
              <button
                onClick={handleLogout}
                className="p-2 sm:px-3 sm:py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200/80 hover:border-rose-300 transition-all flex items-center gap-1.5 font-bold text-xs shrink-0 active:scale-95 shadow-2xs ml-1"
                title="Sign Out of Admin Panel"
              >
                <LogOut className="w-4 h-4 text-rose-600" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </div>
          <div className="p-4 sm:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto space-y-6">
            {isLoading && (
              <div className="bg-amber-50 border border-amber-200 text-amber-900 p-3 rounded-xl text-xs font-semibold flex items-center justify-between">
                <span>Syncing live database with Supabase...</span>
                <span className="animate-pulse">● Live</span>
              </div>
            )}

            {activeTab === 'dashboard' && (
              <DashboardPage
                orders={orders}
                preorders={preorders}
                preorderItems={preorderItems}
                inventoryItems={inventoryItems}
                products={products}
                expenses={expenses}
                eurRate={eurRate}
                customers={customers}
                lastSyncAt={lastSyncAt}
                onUpdateOrderStatus={handleUpdateOrderStatus}
                promoCodes={promoCodes}
                deliveryPrices={deliveryPrices}
                bundleConfig={bundleConfig}
                giftConfig={giftConfig}
                popups={popups}
                settings={settings}
                onNavigate={(tab) => setActiveTab(tab)}
              />
            )}

            {activeTab === 'inventory' && (
              <InventoryPage
                inventoryItems={inventoryItems}
                onSaveItem={handleSaveInventoryItem}
                onSaveBulkItems={handleSaveBulkInventoryItems}
                onDeleteItem={handleDeleteInventoryItem}
                onDeleteBulkItems={handleDeleteBulkInventoryItems}
                defaultEurRate={eurRate}
                showToast={showToast}
              />
            )}

            {activeTab === 'products' && (
              <ProductsPage
                products={products}
                inventoryItems={inventoryItems}
                categories={categories}
                subCategories={subCategories}
                promoCodes={promoCodes}
                onSaveProduct={handleSaveProduct}
                onDeleteProduct={handleDeleteProduct}
                showToast={showToast}
              />
            )}

            {activeTab === 'categories' && (
              <CategoriesPage
                categories={categories}
                subCategories={subCategories}
                onSaveCategory={handleSaveCategory}
                onDeleteCategory={handleDeleteCategory}
                onDeleteSubCategory={handleDeleteSubCategory}
                showToast={showToast}
              />
            )}

            {activeTab === 'promos' && (
              <PromoCodesPage
                promoCodes={promoCodes}
                onSavePromoCode={handleSavePromoCode}
                onDeletePromoCode={handleDeletePromoCode}
                onToggleStatus={handleTogglePromoStatus}
              />
            )}

            {activeTab === 'wholesale' && (
              <WholesalePage
                products={wholesaleProducts}
                config={wholesaleConfig}
                onSaveProduct={handleSaveWholesaleProduct}
                onDeleteProduct={handleDeleteWholesaleProduct}
                onSetPassword={(password) => handleWholesaleAccessAction('setPassword', password)}
                onRotateLink={() => handleWholesaleAccessAction('rotateLink')}
                showToast={showToast}
              />
            )}

            {activeTab === 'gift' && (
            <GiftPage
              products={products}
              giftConfig={giftConfig}
              onSaveGiftConfig={handleSaveGiftConfig}
            />
          )}
          {activeTab === 'bundle' && (
              <BundlePage
                products={products}
                bundleConfig={bundleConfig}
                onSaveBundle={handleSaveBundle}
                showToast={showToast}
              />
            )}

            {activeTab === 'delivery' && (
              <DeliveryPricesPage
                deliveryPrices={deliveryPrices}
                onSaveDeliveryPrice={handleSaveDeliveryPrice}
                onSaveBulkDeliveryPrices={handleSaveBulkDeliveryPrices}
                onDeleteDeliveryPrice={handleDeleteDeliveryPrice}
                showToast={showToast}
              />
            )}

            {activeTab === 'orders' && (
              <OrdersPage
                orders={orders}
                inventoryItems={inventoryItems}
                products={products}
                deliveryPrices={deliveryPrices}
                customers={customers}
                onUpdateStatus={handleUpdateOrderStatus}
                onDeleteOrder={handleDeleteOrder}
                onEditOrderItems={handleEditOrderItems}
                onAddOrder={handleAddManualOrder}
                onLogPayment={handleLogPayment}
                onOrderPatch={(orderId, patch) =>
                  setOrders(prev => prev.map(o => o.id === orderId ? { ...o, ...patch } : o))
                }
                showToast={showToast}
                defaultEurRate={eurRate}
              />
            )}

            {activeTab === 'preorders' && (
              <PreordersPage
                preorders={preorders}
                preorderItems={preorderItems}
                inventoryItems={inventoryItems}
                products={products}
                customers={customers}
                onToggleStatus={handleTogglePreorderStatus}
                onDeletePreorder={handleDeletePreorder}
                onSavePreorder={handleSavePreorder}
                onFulfillItem={handleFulfillPreorderItem}
                onUnfulfillItem={handleUnfulfillPreorderItem}
                defaultEurRate={eurRate}
              />
            )}

            {activeTab === 'pos' && (
              <PosPage
                products={products}
                inventoryItems={inventoryItems}
                customers={customers}
                showToast={showToast}
                onCompleteSale={async (data) => {
                  await handleAddPosOrder({
                    items: data.cart.map(c => ({ productId: c.productId, name: c.name, qty: c.qty, price: c.price, variant: c.variant, flavor: c.flavor })),
                    subtotal: data.subtotal,
                    total: data.totalAmount,
                    firstName: data.customerName,
                    phone: data.customerPhone,
                    address: data.address,
                    wilaya: data.wilaya,
                    commune: data.commune,
                    paymentStatus: data.paymentStatus
                  });
                }}
              />
            )}

            {activeTab === 'unpaid' && (
              <UnpaidOrdersPage
                orders={orders}
                inventoryItems={inventoryItems}
                products={products}
                onMarkAsPaid={(id) => handleLogPayment(id, 0, true)}
                onDeleteOrder={handleDeleteOrder}
                showToast={showToast}
              />
            )}

            {activeTab === 'expenses' && (
              <ExpensesPage
                expenses={expenses}
                onAddExpense={handleAddExpense}
                onDeleteExpense={handleDeleteExpense}
                eurRate={eurRate}
              />
            )}

            {activeTab === 'customers' && (
              <CustomersPage
                customers={customers}
                orders={orders}
                onSaveCustomer={handleSaveCustomer}
                onDeleteCustomer={handleDeleteCustomer}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsPage
                settings={settings}
                products={products}
                inventoryItems={inventoryItems}
                categories={categories}
                subCategories={subCategories}
                customers={customers}
                orders={orders}
                preorders={preorders}
                preorderItems={preorderItems}
                expenses={expenses}
                onSaveSettings={handleSaveSettings}
                onSaveHomeNewArrivals={handleSaveHomeNewArrivals}
                showToast={showToast}
              />
            )}

            {activeTab === 'notes' && (
              <NotesPage
                note={note}
                onSave={handleSaveNote}
                showToast={showToast}
              />
            )}

            {activeTab === 'popups' && (
              <PopupsPage
                popups={popups}
                onSavePopup={handleSavePopup}
                onDeletePopup={handleDeletePopup}
                showToast={showToast}
              />
            )}

            {activeTab === 'logs' && (
              <LogsPage showToast={showToast} />
            )}
          </div>
          </div>
        </main>
      </div>

      {/* ── Mobile Bottom Quick-Navigation Bar ── */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 md:hidden bg-slate-900/95 backdrop-blur-md border-t border-slate-800 px-2 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] flex items-end justify-around text-white shadow-2xl">
        <button
          onClick={() => setActiveTab('dashboard')}
          className={`flex flex-col items-center justify-center gap-1 min-w-[52px] min-h-[52px] px-2 py-1.5 rounded-xl text-[10px] font-bold transition-all ${
            activeTab === 'dashboard' ? 'text-red-400 bg-slate-800' : 'text-slate-400 hover:text-white'
          }`}
        >
          <LayoutDashboard className="w-5 h-5" />
          <span>Home</span>
        </button>

        <button
          onClick={() => setActiveTab('inventory')}
          className={`flex flex-col items-center justify-center gap-1 min-w-[52px] min-h-[52px] px-2 py-1.5 rounded-xl text-[10px] font-bold transition-all ${
            activeTab === 'inventory' ? 'text-red-400 bg-slate-800' : 'text-slate-400 hover:text-white'
          }`}
        >
          <Boxes className="w-5 h-5" />
          <span>Stock</span>
        </button>

        <button
          onClick={() => setActiveTab('products')}
          className={`flex flex-col items-center justify-center gap-1 min-w-[52px] min-h-[52px] px-2 py-1.5 rounded-xl text-[10px] font-bold transition-all ${
            activeTab === 'products' ? 'text-red-400 bg-slate-800' : 'text-slate-400 hover:text-white'
          }`}
        >
          <ShoppingBag className="w-5 h-5" />
          <span>Products</span>
        </button>

        <button
          onClick={() => setActiveTab('orders')}
          className={`flex flex-col items-center justify-center gap-1 min-w-[52px] min-h-[52px] px-2 py-1.5 rounded-xl text-[10px] font-bold transition-all relative ${
            activeTab === 'orders' ? 'text-red-400 bg-slate-800' : 'text-slate-400 hover:text-white'
          }`}
        >
          <span className="relative">
            <ShoppingCart className="w-5 h-5" />
            {unpaidCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 bg-amber-500 text-slate-950 font-black text-[8px] min-w-[14px] h-3.5 px-0.5 rounded-full flex items-center justify-center">
                {unpaidCount}
              </span>
            )}
          </span>
          <span>Orders</span>
        </button>

        <button
          onClick={() => setActiveTab('pos')}
          className={`flex flex-col items-center justify-center gap-1 min-w-[52px] min-h-[52px] px-2 py-1.5 rounded-xl text-[10px] font-bold transition-all ${
            activeTab === 'pos' ? 'text-red-400 bg-slate-800' : 'text-slate-400 hover:text-white'
          }`}
        >
          <Calculator className="w-5 h-5" />
          <span>POS</span>
        </button>

        <button
          onClick={() => setIsMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center gap-1 min-w-[52px] min-h-[52px] px-2 py-1.5 rounded-xl text-[10px] font-bold text-slate-400 hover:text-white transition-all"
        >
          <Menu className="w-5 h-5" />
          <span>More</span>
        </button>
      </nav>

      {/* ── Global Search Modal ── */}
      {searchOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-start justify-center p-3 sm:p-4 pt-16 sm:pt-20" onClick={() => setSearchOpen(false)}>
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden max-h-[calc(100dvh-5rem)] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-100">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                ref={searchInputRef}
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search orders, products, customers..."
                className="flex-1 min-w-0 text-sm outline-none text-slate-900 placeholder:text-slate-400"
                autoFocus
              />
              <button onClick={() => setSearchOpen(false)} className="p-1.5 rounded-lg hover:bg-slate-100 shrink-0"><X className="w-4 h-4 text-slate-400" /></button>
            </div>
            <div className="max-h-[min(24rem,60dvh)] overflow-y-auto divide-y divide-slate-50">
              {searchQuery.trim().length < 2 ? (
                <div className="p-6 text-center text-xs text-slate-400">Type at least 2 characters to search</div>
              ) : searchResults.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">No results for &ldquo;{searchQuery}&rdquo;</div>
              ) : searchResults.map((r, i) => (
                <div key={i} onClick={() => { setActiveTab(r.tab as any); setSearchOpen(false); setSearchQuery(''); }}
                  className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 cursor-pointer transition-colors min-h-[52px]">
                  <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-sm ${r.type === 'order' ? 'bg-blue-50' : r.type === 'product' ? 'bg-emerald-50' : 'bg-sky-50'}`}>
                    {r.type === 'order' ? '📦' : r.type === 'product' ? '🧴' : '👤'}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">{r.title}</div>
                    <div className="text-[10px] text-slate-400 truncate">{r.sub}</div>
                  </div>
                  <span className="text-[10px] text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full capitalize shrink-0">{r.type}</span>
                </div>
              ))}
            </div>
            <div className="px-4 py-2.5 border-t border-slate-100 text-[10px] text-slate-400 flex items-center gap-3 flex-wrap">
              <span><kbd className="bg-slate-100 px-1.5 py-0.5 rounded font-mono">Esc</kbd> to close</span>
              <span className="hidden sm:inline"><kbd className="bg-slate-100 px-1.5 py-0.5 rounded font-mono">Enter</kbd> to navigate</span>
            </div>
          </div>
        </div>
      )}

      {/* ── Budget & Currency Exchange Modal ── */}
      <BudgetModal
        isOpen={isBudgetModalOpen}
        onClose={() => setIsBudgetModalOpen(false)}
        settings={settings}
        onSaveSettings={handleSaveSettings}
        showToast={showToast}
      />
    </div>
  );
}
