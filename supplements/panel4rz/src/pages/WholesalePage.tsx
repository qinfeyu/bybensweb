import React, { useState } from 'react';
import type { WholesaleConfigInfo, WholesaleProduct } from '../types';
import { uploadToCloudinary } from '../lib/cloudinary';
import { Check, Copy, Edit2, Eye, EyeOff, ImagePlus, KeyRound, Link2, Lock, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';

interface WholesalePageProps {
  products: WholesaleProduct[];
  config: WholesaleConfigInfo;
  onSaveProduct: (product: Partial<WholesaleProduct>) => Promise<void>;
  onDeleteProduct: (id: string) => Promise<void>;
  onSetPassword: (password: string) => Promise<void>;
  onRotateLink: () => Promise<void>;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export const WholesalePage: React.FC<WholesalePageProps> = ({
  products,
  config,
  onSaveProduct,
  onDeleteProduct,
  onSetPassword,
  onRotateLink,
  showToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<WholesaleProduct> | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState<number | ''>('');
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [urlDraft, setUrlDraft] = useState('');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [active, setActive] = useState(true);
  const [sortOrder, setSortOrder] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [copied, setCopied] = useState(false);

  const customerLink = config.linkKey
    ? `${window.location.origin}/supplements/wholesale?k=${encodeURIComponent(config.linkKey)}`
    : '';

  const filtered = products.filter((p) =>
    !searchQuery.trim() || p.name.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  const openModal = (product?: WholesaleProduct) => {
    setEditing(product || null);
    setName(product?.name || '');
    setDescription(product?.description || '');
    setPrice(product?.price ?? '');
    const storedImages = Array.isArray(product?.image_urls)
      ? product!.image_urls.filter(Boolean)
      : [];
    const existingImages = storedImages.length
      ? storedImages
      : (product?.image_url ? [product.image_url] : []);
    setImageUrls(existingImages);
    setUrlDraft('');
    setBrokenImages({});
    setActive(product ? product.active !== false : true);
    setSortOrder(product?.sort_order || 0);
    setIsModalOpen(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please choose an image file', 'error');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      showToast('Image must be under 10 MB', 'error');
      return;
    }
    setIsUploading(true);
    try {
      const uploadedUrl = await uploadToCloudinary(file, 'bybens-wholesale');
      setImageUrls((prev) => (prev.includes(uploadedUrl) ? prev : [...prev, uploadedUrl]));
      showToast('Image added');
    } catch (err: any) {
      showToast('Upload failed: ' + (err?.message || 'unknown error'), 'error');
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleAddUrl = () => {
    const value = urlDraft.trim();
    if (!/^https?:\/\/\S+$/i.test(value)) {
      showToast('Enter a full image URL starting with http:// or https://', 'error');
      return;
    }
    setImageUrls((prev) => (prev.includes(value) ? prev : [...prev, value]));
    setUrlDraft('');
    showToast('Image added');
  };

  const removeImage = (url: string) => {
    setImageUrls((prev) => prev.filter((u) => u !== url));
  };

  const makeCover = (url: string) => {
    setImageUrls((prev) => [url, ...prev.filter((u) => u !== url)]);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast('Product name is required', 'error');
      return;
    }
    if (price === '' || Number(price) < 0) {
      showToast('Enter a valid price', 'error');
      return;
    }
    let finalImages = imageUrls;
    const draftValue = urlDraft.trim();
    if (draftValue) {
      if (!/^https?:\/\/\S+$/i.test(draftValue)) {
        showToast('Enter a full image URL starting with http:// or https://', 'error');
        return;
      }
      if (!finalImages.includes(draftValue)) finalImages = [...finalImages, draftValue];
    }
    setIsSaving(true);
    try {
      await onSaveProduct({
        id: editing?.id,
        name: name.trim(),
        description: description.trim(),
        price: Number(price),
        image_url: finalImages[0] || '',
        image_urls: finalImages,
        active,
        sort_order: Number(sortOrder) || 0,
      });
      setIsModalOpen(false);
    } catch (err: any) {
      showToast('Could not save product: ' + (err?.message || 'unknown error'), 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopy = async () => {
    if (!customerLink) return;
    try {
      await navigator.clipboard.writeText(customerLink);
      setCopied(true);
      showToast('Private link copied');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('Could not copy — select and copy the link manually', 'error');
    }
  };

  const handleSetPassword = async () => {
    if (password.length < 8) {
      showToast('Password must be at least 8 characters', 'error');
      return;
    }
    if (config.hasPassword && !window.confirm('Replace the current wholesale password? All visitors will be signed out.')) return;
    setBusyAction('password');
    try {
      await onSetPassword(password);
      setPassword('');
      setShowPassword(false);
    } finally {
      setBusyAction(null);
    }
  };

  const handleRotate = async () => {
    if (!window.confirm('Rotate the private link? The old link stops working immediately and all visitors are signed out.')) return;
    setBusyAction('link');
    try {
      await onRotateLink();
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Lock className="w-5 h-5 text-violet-600" />
            <span>Wholesale Catalogue (Private)</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Hidden catalogue behind a private link and password. Not shown to regular customers.
          </p>
        </div>
        <button
          onClick={() => openModal()}
          className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl flex items-center gap-2 transition-colors shadow-sm shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Product
        </button>
      </div>

      {/* Access settings */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-3">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Link2 className="w-4 h-4 text-violet-600" /> Customer link
          </h2>
          <p className="text-xs text-slate-500">Send this link only to wholesalers. It asks for the password below.</p>
          <div className="flex gap-2">
            <input
              readOnly
              value={customerLink || 'No link yet — use Rotate to create one'}
              onFocus={(e) => e.target.select()}
              className="flex-1 min-w-0 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono text-slate-700 focus:outline-none"
            />
            <button
              onClick={handleCopy}
              disabled={!customerLink}
              title="Copy customer link"
              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition-colors disabled:opacity-40"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            </button>
            <button
              onClick={handleRotate}
              disabled={busyAction !== null}
              title="Rotate link"
              className="px-3 py-2 bg-violet-50 hover:bg-violet-100 text-violet-700 rounded-xl transition-colors disabled:opacity-40"
            >
              <RefreshCw className={`w-4 h-4 ${busyAction === 'link' ? 'animate-spin' : ''}`} />
            </button>
          </div>
          <p className="text-[11px] text-slate-400">
            Rotating invalidates the previous link and signs out current visitors.
          </p>
        </div>

        <div className="space-y-3">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-violet-600" /> Page password
          </h2>
          <p className="text-xs text-slate-500">
            Status:{' '}
            <span className={config.hasPassword ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold'}>
              {config.hasPassword ? 'Set' : 'Not set — the page is currently locked for everyone'}
            </span>
          </p>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={config.hasPassword ? 'New password' : 'Choose a password (8+ characters)'}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 pr-9 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-600/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2 top-1.5 p-1 text-slate-400 hover:text-slate-600"
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <button
              onClick={handleSetPassword}
              disabled={busyAction !== null || !password}
              className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs rounded-xl transition-colors disabled:opacity-40"
            >
              {config.hasPassword ? 'Update' : 'Set password'}
            </button>
          </div>
          <p className="text-[11px] text-slate-400">
            Stored as a salted hash. Changing it signs out everyone immediately.
          </p>
        </div>
      </div>

      {/* Products */}
      <div className="flex items-center gap-2 bg-white px-4 py-3 rounded-2xl border border-slate-200/80 shadow-sm">
        <Search className="w-4 h-4 text-slate-400" />
        <input
          type="text"
          placeholder="Search wholesale products..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="flex-1 bg-transparent text-xs text-slate-900 focus:outline-none"
        />
        <span className="text-[11px] text-slate-400 shrink-0">
          {products.filter((p) => p.active).length} visible / {products.length} total
        </span>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        <div className="overflow-x-auto thin-scrollbar">
          <table className="w-full text-xs text-left text-slate-700">
            <thead className="bg-slate-50 text-slate-500 font-bold border-b border-slate-200 uppercase tracking-wider text-[11px]">
              <tr>
                <th className="p-3">Image</th>
                <th className="p-3">Name</th>
                <th className="p-3">Description</th>
                <th className="p-3">Price</th>
                <th className="p-3">Order</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    No wholesale products yet. Add one to get started.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="p-3">
                      {p.image_url ? (
                        <div className="relative w-12 h-12">
                          <img src={p.image_url} alt="" className="w-12 h-12 object-contain rounded-lg border border-slate-200 bg-slate-50" />
                          {Array.isArray(p.image_urls) && p.image_urls.length > 1 && (
                            <span className="absolute -bottom-1 -right-1 bg-violet-600 text-white text-[9px] font-bold rounded-full px-1.5 py-0.5">
                              {p.image_urls.length}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400">
                          <ImagePlus className="w-4 h-4" />
                        </div>
                      )}
                    </td>
                    <td className="p-3 font-bold text-slate-900">{p.name}</td>
                    <td className="p-3 text-slate-500 max-w-[320px] truncate">{p.description || '—'}</td>
                    <td className="p-3 font-black text-slate-900">{Number(p.price || 0).toLocaleString()} DA</td>
                    <td className="p-3">{p.sort_order}</td>
                    <td className="p-3">
                      <span className={`px-2 py-1 rounded-full text-[10px] font-black ${p.active ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>
                        {p.active ? 'Visible' : 'Hidden'}
                      </span>
                    </td>
                    <td className="p-3 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          onClick={() => openModal(p)}
                          className="p-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg"
                          title="Edit"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => {
                            if (window.confirm(`Delete "${p.name}" from the wholesale catalogue?`)) onDeleteProduct(p.id);
                          }}
                          className="p-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded-lg"
                          title="Delete"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-lg w-full max-h-[calc(100dvh-1rem)] sm:max-h-[90vh] overflow-hidden flex flex-col">
            <div className="flex items-center justify-between p-5 border-b border-slate-100 shrink-0">
              <h3 className="font-bold text-slate-900 text-base">
                {editing ? 'Edit Wholesale Product' : 'New Wholesale Product'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600 p-1 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs overflow-y-auto flex-1 min-h-0">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-600/20"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Price (DA) *</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="any"
                    value={price}
                    onChange={(e) => setPrice(e.target.value === '' ? '' : Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-600/20"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Display order</label>
                  <input
                    type="number"
                    step="1"
                    value={sortOrder}
                    onChange={(e) => setSortOrder(Number(e.target.value) || 0)}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-600/20"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Short description</label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-600/20 resize-none"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Images</label>
                <p className="text-[11px] text-slate-400 mb-2">
                  Add one or more pictures. The first image is the cover; customers can swipe through the rest.
                </p>

                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="https://example.com/image.jpg"
                    value={urlDraft}
                    onChange={(e) => setUrlDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddUrl();
                      }
                    }}
                    className="flex-1 min-w-0 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-violet-600/20"
                  />
                  <button
                    type="button"
                    onClick={handleAddUrl}
                    className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl whitespace-nowrap"
                  >
                    Add URL
                  </button>
                  <label className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl cursor-pointer font-bold whitespace-nowrap">
                    {isUploading ? 'Uploading...' : 'Upload'}
                    <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                  </label>
                </div>

                {imageUrls.length > 0 ? (
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {imageUrls.map((url, index) => (
                      <div
                        key={url}
                        className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-50 aspect-square"
                      >
                        {brokenImages[url] ? (
                          <div className="absolute inset-0 flex items-center justify-center text-[10px] text-slate-400 text-center px-1 pb-6">
                            Preview unavailable
                          </div>
                        ) : (
                          <img
                            src={url}
                            alt=""
                            className="w-full h-full object-contain"
                            onError={() => setBrokenImages((prev) => ({ ...prev, [url]: true }))}
                          />
                        )}
                        {index === 0 && (
                          <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-violet-600 text-white text-[9px] font-bold">
                            Cover
                          </span>
                        )}
                        <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 p-1 bg-slate-900/55">
                          {index !== 0 ? (
                            <button
                              type="button"
                              onClick={() => makeCover(url)}
                              className="text-[9px] font-bold text-white bg-white/20 hover:bg-white/30 rounded px-1.5 py-0.5"
                            >
                              Set cover
                            </button>
                          ) : (
                            <span className="text-[9px] font-bold text-white/80">Image {index + 1}</span>
                          )}
                          <button
                            type="button"
                            onClick={() => removeImage(url)}
                            className="ml-auto text-[9px] font-bold text-white bg-rose-600/90 hover:bg-rose-600 rounded px-1.5 py-0.5"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-3 text-[11px] text-slate-400">No images yet.</p>
                )}
              </div>

              <label className="flex items-center gap-2 cursor-pointer font-bold text-slate-700">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300"
                />
                <span>Visible on the wholesale page</span>
              </label>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-5 py-2 bg-red-600 hover:bg-red-700 text-white font-bold rounded-xl text-xs shadow-sm disabled:opacity-50"
                >
                  {isSaving ? 'Saving...' : editing ? 'Update Product' : 'Add Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
