import React, { useState } from 'react';
import type { Customer, Order } from '../types';
import { PhoneContactAction } from '../components/PhoneContactAction';
import { WhatsAppTemplates } from '../lib/whatsapp';
import { WILAYA_OPTIONS } from '../lib/algeriaLocations';
import { 
  Users, 
  Search, 
  ShoppingBag, 
  Phone, 
  MapPin, 
  Globe, 
  Lock, 
  Plus, 
  X, 
  Check, 
  History, 
  ArrowRightLeft,
  Trash2,
  Pencil
} from 'lucide-react';

interface CustomersPageProps {
  customers: Customer[];
  orders: Order[];
  onSaveCustomer?: (cust: Customer, prevPhone?: string) => Promise<void>;
  onDeleteCustomer?: (id: string) => Promise<void>;
}

export const CustomersPage: React.FC<CustomersPageProps> = ({
  customers,
  orders,
  onSaveCustomer,
  onDeleteCustomer
}) => {
  const [activeGroupTab, setActiveGroupTab] = useState<'public' | 'private'>('public');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingCust, setEditingCust] = useState<Customer | null>(null);
  const [historyModalCust, setHistoryModalCust] = useState<Customer | null>(null);

  // New Customer Form State
  const [newCustName, setNewCustName] = useState('');
  const [newCustPhone, setNewCustPhone] = useState('');
  const [newCustWilaya, setNewCustWilaya] = useState('');
  const [newCustCommune, setNewCustCommune] = useState('');
  const [newCustAddress, setNewCustAddress] = useState('');
  const [newCustGroup, setNewCustGroup] = useState<'public' | 'private'>('public');

  // Local managed customers state fallback
  const [localCustomers, setLocalCustomers] = useState<Customer[]>(() => {
    let stored: Customer[] = [];
    try {
      stored = JSON.parse(localStorage.getItem('bb_customers_cache') || '[]');
    } catch(e) {}

    const map = new Map<string, Customer>();
    stored.forEach(c => { if (c.phone || c.id) map.set(c.phone || c.id, c); });
    customers.forEach(c => { if (c.phone || c.id) map.set(c.phone || c.id, c); });

    // Seed customers from orders if empty
    orders.forEach(o => {
      const phone = (o.phone || '').trim();
      if (phone && !map.has(phone)) {
        map.set(phone, {
          id: `cust_${phone}`,
          first_name: o.firstName || o.first_name || '',
          last_name: o.lastName || o.last_name || '',
          name: `${o.firstName || o.first_name || ''} ${o.lastName || o.last_name || ''}`.trim() || 'Customer',
          phone: phone,
          wilaya: o.wilaya || '',
          commune: o.commune || '',
          address: o.address || '',
          group: 'public'
        });
      }
    });

    const initialList = Array.from(map.values());
    if (initialList.length === 0) {
      return [
        {
          id: 'cust_0550123456',
          name: 'Mohamed Karim',
          phone: '0550123456',
          wilaya: 'Alger',
          commune: 'Bab Ezzouar',
          group: 'public'
        },
        {
          id: 'cust_0661987654',
          name: 'Sofiane Amrani',
          phone: '0661987654',
          wilaya: 'Oran',
          commune: 'Es Senia',
          group: 'public'
        },
        {
          id: 'cust_0770112233',
          name: 'Yacine Brahimi',
          phone: '0770112233',
          wilaya: 'Constantine',
          commune: 'Zighoud Youcef',
          group: 'private'
        },
        {
          id: 'cust_0555443322',
          name: 'Fitness Club Alger (Gym VIP)',
          phone: '0555443322',
          wilaya: 'Alger',
          commune: 'Hydra',
          group: 'private'
        }
      ];
    }

    return initialList;
  });

  const saveLocalCustomers = (nextCusts: Customer[]) => {
    setLocalCustomers(nextCusts);
    localStorage.setItem('bb_customers_cache', JSON.stringify(nextCusts));
  };

  const handleSeedSampleCustomers = async () => {
    const sampleCusts: Customer[] = [
      {
        id: 'cust_0550123456',
        name: 'Mohamed Karim',
        phone: '0550123456',
        wilaya: 'Alger',
        commune: 'Bab Ezzouar',
        group: 'public'
      },
      {
        id: 'cust_0661987654',
        name: 'Sofiane Amrani',
        phone: '0661987654',
        wilaya: 'Oran',
        commune: 'Es Senia',
        group: 'public'
      },
      {
        id: 'cust_0770112233',
        name: 'Yacine Brahimi',
        phone: '0770112233',
        wilaya: 'Constantine',
        commune: 'Zighoud Youcef',
        group: 'private'
      },
      {
        id: 'cust_0555443322',
        name: 'Fitness Club Alger (Gym VIP)',
        phone: '0555443322',
        wilaya: 'Alger',
        commune: 'Hydra',
        group: 'private'
      }
    ];

    saveLocalCustomers(sampleCusts);
    if (onSaveCustomer) {
      for (const c of sampleCusts) {
        await onSaveCustomer(c);
      }
    }
  };

  // Filter customers by group tab & search query
  const filteredCustomers = localCustomers.filter(c => {
    const custGroup = (c.group || 'public').toLowerCase();
    if (custGroup !== activeGroupTab) return false;

    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    const fullName = `${c.first_name || ''} ${c.last_name || ''} ${c.name || ''}`.toLowerCase();
    return fullName.includes(q) || (c.phone || '').includes(q) || (c.wilaya || '').toLowerCase().includes(q);
  });

  // Count metrics
  const publicCount = localCustomers.filter(c => (c.group || 'public').toLowerCase() === 'public').length;
  const privateCount = localCustomers.filter(c => (c.group || 'public').toLowerCase() === 'private').length;

  // Split a full name into first_name / last_name + name
  const splitName = (full: string) => {
    const name = full.trim();
    const spaceIdx = name.indexOf(' ');
    if (spaceIdx === -1) return { name, first_name: name, last_name: '' };
    return {
      name,
      first_name: name.slice(0, spaceIdx).trim(),
      last_name: name.slice(spaceIdx + 1).trim()
    };
  };

  const openAddModal = () => {
    setEditingCust(null);
    setNewCustName('');
    setNewCustPhone('');
    setNewCustWilaya('');
    setNewCustCommune('');
    setNewCustAddress('');
    setNewCustGroup('public');
    setIsAddModalOpen(true);
  };

  const normalizeWilayaValue = (value: string) => {
    const raw = String(value || '').trim();
    if (!raw) return '';
    const rawNorm = raw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const digits = raw.match(/\b\d+\b/);
    const num = digits ? parseInt(digits[0], 10) : NaN;
    const found = WILAYA_OPTIONS.find(w => {
      if (w.label.toLowerCase() === rawNorm || w.name.toLowerCase() === rawNorm || w.code === raw) return true;
      const wNorm = w.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (wNorm === rawNorm) return true;
      if (!Number.isNaN(num) && parseInt(w.code, 10) === num) return true;
      return false;
    });
    return found ? found.label : raw;
  };

  const communesForWilaya = (wilaya: string) => {
    const raw = String(wilaya || '').trim();
    if (!raw) return [] as string[];
    const found = WILAYA_OPTIONS.find(w => w.label === raw || w.name === raw || w.code === raw || w.label.toLowerCase() === raw.toLowerCase());
    return found?.communes || [];
  };

  const openEditModal = (cust: Customer) => {
    setEditingCust(cust);
    setNewCustName(`${cust.first_name || ''} ${cust.last_name || ''}`.trim() || cust.name || '');
    setNewCustPhone(cust.phone || '');
    setNewCustWilaya(normalizeWilayaValue(cust.wilaya || ''));
    setNewCustCommune(cust.commune || '');
    setNewCustAddress(cust.address || '');
    setNewCustGroup((cust.group || 'public').toLowerCase() === 'private' ? 'private' : 'public');
    setIsAddModalOpen(true);
  };

  const closeModal = () => {
    setIsAddModalOpen(false);
    setEditingCust(null);
  };

  // Add Customer Handler
  const handleCreateCustomer = async () => {
    if (!newCustPhone.trim()) return;

    const existingCust = localCustomers.find(c => c.phone === newCustPhone.trim());
    const { name, first_name, last_name } = splitName(newCustName);
    const newCust: Customer = {
      id: existingCust?.id || `cust_${Date.now()}`,
      name: name || 'Customer',
      first_name,
      last_name,
      phone: newCustPhone.trim(),
      wilaya: newCustWilaya.trim(),
      commune: newCustCommune.trim(),
      address: newCustAddress.trim(),
      group: newCustGroup
    };

    const nextCusts = [newCust, ...localCustomers.filter(c => c.phone !== newCust.phone)];
    saveLocalCustomers(nextCusts);

    if (onSaveCustomer) {
      await onSaveCustomer(newCust);
    }

    closeModal();
  };

  // Update Customer Handler
  const handleUpdateCustomer = async () => {
    if (!editingCust) return;
    if (!newCustPhone.trim()) return;

    const prevPhone = editingCust.phone;
    if (prevPhone && newCustPhone.trim() !== prevPhone && localCustomers.some(c => c.id !== editingCust.id && c.phone === newCustPhone.trim())) {
      alert(`Another customer already uses the phone ${newCustPhone.trim()}.`);
      return;
    }

    const { name, first_name, last_name } = splitName(newCustName);
    const updated: Customer = {
      ...editingCust,
      name: name || editingCust.name || 'Customer',
      first_name,
      last_name,
      phone: newCustPhone.trim(),
      wilaya: newCustWilaya.trim(),
      commune: newCustCommune.trim(),
      address: newCustAddress.trim(),
      group: newCustGroup
    };

    const nextCusts = localCustomers
      .filter(c => c.id !== editingCust.id && c.phone !== newCustPhone.trim())
      .concat([updated]);
    saveLocalCustomers(nextCusts);

    if (onSaveCustomer) {
      await onSaveCustomer(updated, prevPhone !== newCustPhone.trim() ? prevPhone : undefined);
    }

    closeModal();
  };

  // Toggle Group Handler (Public <-> Private)
  const handleToggleCustomerGroup = async (cust: Customer) => {
    const nextGroup: 'public' | 'private' = (cust.group || 'public').toLowerCase() === 'public' ? 'private' : 'public';
    const updated: Customer = { ...cust, group: nextGroup };

    const nextCusts = localCustomers.map(c => c.phone === cust.phone ? updated : c);
    saveLocalCustomers(nextCusts);

    if (onSaveCustomer) {
      await onSaveCustomer(updated);
    }
  };

  // Delete Customer Handler
  const handleDeleteCustomer = async (cust: Customer) => {
    if (!confirm(`Delete customer profile for ${cust.name || cust.phone}?`)) return;

    const nextCusts = localCustomers.filter(c => c.phone !== cust.phone && c.id !== cust.id);
    saveLocalCustomers(nextCusts);

    if (onDeleteCustomer && cust.id) {
      await onDeleteCustomer(cust.id);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">Customers Ledger</h1>
          <p className="text-xs text-slate-500 mt-0.5">Organize clients into Public & Private groups with purchase histories.</p>
        </div>

        <button
          onClick={openAddModal}
          className="flex items-center gap-1.5 bg-red-700 hover:bg-red-800 text-white font-bold text-xs px-4 py-2.5 rounded-xl shadow-sm transition-all"
        >
          <Plus className="w-4 h-4" />
          <span>New Customer</span>
        </button>
      </div>

      {/* Tabs & Search */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col sm:flex-row gap-3 items-center justify-between">
        {/* Public vs Private Group Tabs */}
        <div className="flex p-1 bg-slate-100 rounded-xl gap-1 w-full sm:w-auto">
          <button
            onClick={() => setActiveGroupTab('public')}
            className={`flex items-center gap-2 px-5 py-2 rounded-lg text-xs font-bold transition-all ${
              activeGroupTab === 'public'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Public Group ({publicCount})</span>
          </button>

          <button
            onClick={() => setActiveGroupTab('private')}
            className={`flex items-center gap-2 px-5 py-2 rounded-lg text-xs font-bold transition-all ${
              activeGroupTab === 'private'
                ? 'bg-amber-50 text-amber-900 border border-amber-300/60 shadow-sm'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            <Lock className="w-3.5 h-3.5 text-amber-600" />
            <span>Private Group ({privateCount})</span>
          </button>
        </div>

        {/* Search Input */}
        <div className="relative max-w-md w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search by name, phone, or wilaya..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-red-600/20"
          />
        </div>
      </div>

      {/* Customer Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredCustomers.map(cust => {
          const custOrders = orders.filter(o => o.phone === cust.phone);
          const totalSpent = custOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
          const isPrivate = (cust.group || 'public').toLowerCase() === 'private';

          return (
            <div key={cust.id || cust.phone} className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-xs ${
                    isPrivate ? 'bg-amber-100 text-amber-900' : 'bg-blue-100 text-blue-900'
                  }`}>
                    {isPrivate ? <Lock className="w-5 h-5" /> : <Globe className="w-5 h-5" />}
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">
                      {cust.first_name || cust.name || 'Customer'} {cust.last_name || ''}
                    </h3>
                    <div className="mt-1">
                      <PhoneContactAction
                        phone={cust.phone}
                        customerName={`${cust.first_name || cust.name || 'Customer'} ${cust.last_name || ''}`}
                        message={WhatsAppTemplates.generalGreeting(`${cust.first_name || cust.name || ''}`)}
                      />
                    </div>
                  </div>
                </div>

                {/* Group Badge */}
                <button
                  onClick={() => handleToggleCustomerGroup(cust)}
                  title="Click to switch group"
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider border transition-all flex items-center gap-1 ${
                    isPrivate
                      ? 'bg-amber-100 border-amber-300 text-amber-900 hover:bg-amber-200'
                      : 'bg-blue-50 border-blue-200 text-blue-800 hover:bg-blue-100'
                  }`}
                >
                  <ArrowRightLeft className="w-3 h-3" />
                  <span>{isPrivate ? '🔒 Private' : '🌐 Public'}</span>
                </button>
              </div>

              {(cust.wilaya || cust.commune) && (
                <div className="text-xs text-slate-500 flex items-center gap-1 bg-slate-50 p-2 rounded-xl">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  <span>{[cust.commune, cust.wilaya].filter(Boolean).join(', ')}</span>
                </div>
              )}

              <div className="flex items-center justify-between text-xs pt-3 border-t border-slate-100">
                <div className="text-slate-500">
                  Orders: <strong className="text-slate-900">{custOrders.length}</strong>
                </div>
                <div className="font-extrabold text-emerald-600">
                  {totalSpent.toLocaleString()} DA
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-between pt-1">
                <button
                  onClick={() => setHistoryModalCust(cust)}
                  className="flex items-center gap-1 text-[11px] font-bold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-xl transition-all"
                >
                  <History className="w-3.5 h-3.5" />
                  <span>Purchase Logs</span>
                </button>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openEditModal(cust)}
                    className="p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 rounded-xl transition-all"
                    title="Edit Customer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleDeleteCustomer(cust)}
                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-xl transition-all"
                    title="Delete Customer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {filteredCustomers.length === 0 && (
          <div className="col-span-full bg-white p-12 text-center rounded-2xl border border-slate-200 text-slate-400 space-y-3">
            <Users className="w-8 h-8 mx-auto opacity-40" />
            <div className="text-sm font-medium">No customers found in {activeGroupTab} group.</div>
            <button
              onClick={openAddModal}
              className="px-4 py-2 bg-red-700 hover:bg-red-800 text-white font-bold text-xs rounded-xl"
            >
              + Add New Customer Profile
            </button>
          </div>
        )}
      </div>

      {/* ── NEW / EDIT CUSTOMER MODAL ── */}
      {isAddModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-md w-full max-h-[calc(100dvh-1rem)] sm:max-h-[90vh] overflow-hidden flex flex-col animate-in fade-in zoom-in-95">
            <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between shrink-0">
              <h3 className="font-bold text-slate-900 text-base">{editingCust ? 'Edit Customer Profile' : 'Add New Customer Profile'}</h3>
              <button onClick={closeModal} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs overflow-y-auto flex-1 min-h-0">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Customer Group *</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewCustGroup('public')}
                    className={`py-2 px-3 rounded-xl font-bold border flex items-center justify-center gap-1.5 transition-all ${
                      newCustGroup === 'public'
                        ? 'bg-blue-50 border-blue-300 text-blue-900'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>🌐 Public Group</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setNewCustGroup('private')}
                    className={`py-2 px-3 rounded-xl font-bold border flex items-center justify-center gap-1.5 transition-all ${
                      newCustGroup === 'private'
                        ? 'bg-amber-50 border-amber-300 text-amber-900'
                        : 'bg-slate-50 border-slate-200 text-slate-600'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5 text-amber-600" />
                    <span>🔒 Private Group</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Full Name</label>
                <input
                  type="text"
                  placeholder="e.g. Mohamed Karim"
                  value={newCustName}
                  onChange={(e) => setNewCustName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-semibold text-slate-900"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Phone Number *</label>
                <input
                  type="text"
                  placeholder="e.g. 0550123456"
                  value={newCustPhone}
                  onChange={(e) => setNewCustPhone(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 font-bold text-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Wilaya</label>
                  <select
                    value={newCustWilaya}
                    onChange={(e) => {
                      setNewCustWilaya(e.target.value);
                      setNewCustCommune('');
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5"
                  >
                    <option value="">Select wilaya...</option>
                    {newCustWilaya && !WILAYA_OPTIONS.some(w => w.label === newCustWilaya) && (
                      <option value={newCustWilaya}>{newCustWilaya}</option>
                    )}
                    {WILAYA_OPTIONS.map(w => (
                      <option key={w.code} value={w.label}>{w.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Commune</label>
                  <select
                    value={newCustCommune}
                    onChange={(e) => setNewCustCommune(e.target.value)}
                    disabled={!newCustWilaya}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 disabled:opacity-60"
                  >
                    <option value="">{newCustWilaya ? 'Select commune...' : 'Select wilaya first'}</option>
                    {newCustCommune && !communesForWilaya(newCustWilaya).includes(newCustCommune) && (
                      <option value={newCustCommune}>{newCustCommune}</option>
                    )}
                    {communesForWilaya(newCustWilaya).map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Address</label>
                <input
                  type="text"
                  placeholder="e.g. Cité 20 Août, Rue B"
                  value={newCustAddress}
                  onChange={(e) => setNewCustAddress(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5"
                />
              </div>
            </div>

            <div className="p-5 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between">
              <button
                onClick={closeModal}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs rounded-xl"
              >
                Cancel
              </button>
              <button
                onClick={editingCust ? handleUpdateCustomer : handleCreateCustomer}
                className="px-6 py-2 bg-red-700 hover:bg-red-800 text-white font-bold text-xs rounded-xl shadow-sm flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>{editingCust ? 'Save Changes' : 'Save Customer'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── PURCHASE LOGS HISTORY MODAL ── */}
      {historyModalCust && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-xl w-full max-h-[calc(100dvh-1rem)] sm:max-h-[80vh] overflow-hidden flex flex-col animate-in fade-in zoom-in-95">
            <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  Purchase History — {historyModalCust.name || historyModalCust.phone}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">Phone: {historyModalCust.phone}</p>
              </div>
              <button onClick={() => setHistoryModalCust(null)} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-3 flex-1 text-xs">
              {orders.filter(o => o.phone === historyModalCust.phone).map(order => (
                <div key={order.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between">
                  <div>
                    <div className="font-bold text-slate-900 text-xs">Order #{order.id}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {order.date ? new Date(order.date).toLocaleDateString() : 'Recent'} • {order.items?.length || 0} items
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-extrabold text-emerald-600">{(order.total || 0).toLocaleString()} DA</div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-slate-200 text-slate-700">
                      {order.status}
                    </span>
                  </div>
                </div>
              ))}

              {orders.filter(o => o.phone === historyModalCust.phone).length === 0 && (
                <div className="text-center p-8 text-slate-400">No purchase records found for this customer.</div>
              )}
            </div>

            <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex justify-end">
              <button
                onClick={() => setHistoryModalCust(null)}
                className="px-5 py-2 bg-slate-900 text-white font-bold text-xs rounded-xl"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
