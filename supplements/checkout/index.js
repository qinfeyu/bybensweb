
  // Captured order snapshot for the printable receipt (set on successful submit).
  let _receiptData = null;

  // --- FREE GIFT LOGIC ---
  function updateGiftUI(subtotal, items) {
    items = items || cartGet();
    const sec = document.getElementById('checkoutGiftSection');
    if (!sec) return false;
    
    if (!_giftConfig || !_giftConfig.enabled) {
      sec.style.display = 'none';
      return false;
    }
    const gc = _giftConfig;
    const prod = _allProducts.find(p => String(p.id) === String(gc.productId));
    if (!prod || Number(prod.stock) <= 0) {
      sec.style.display = 'none';
      return false;
    }
    
    sec.style.display = 'block';
    
    const imgEl = document.getElementById('giftImage');
    if (imgEl && prod.imageUrl && prod.imageUrl[0]) imgEl.src = safeImageUrl(prod.imageUrl[0]);
    
    const nameEl = document.getElementById('giftName');
    if (nameEl) nameEl.textContent = prod.name;
    
    const variantObj = gc.variantIndex !== undefined && prod.variants && prod.variants[gc.variantIndex] 
      ? prod.variants[gc.variantIndex] : null;
      
    const variantStr = variantObj 
      ? ((variantObj.weight || '') + (variantObj.unit || ''))
      : '';
    const flavorStr = gc.flavor || '';
    const originalPrice = variantObj && variantObj.price ? variantObj.price : 0;
    
    const vfEl = document.getElementById('giftVariantFlavor');
    if (vfEl) {
      const parts = [variantStr, flavorStr].filter(Boolean).join(' - ');
      vfEl.innerHTML = escapeHtml(parts) + (originalPrice ? ` <span style="text-decoration:line-through; opacity:0.6; margin-left: 8px;">${originalPrice} DA</span>` : '');
    }

    const conditionType = gc.conditionType || 'amount';
    const reqProducts = Array.isArray(gc.requiredProducts) ? gc.requiredProducts : [];
    const reqNames = reqProducts
      .map(id => {
        const p = _allProducts.find(x => String(x.id) === String(id));
        return p ? p.name : '';
      })
      .filter(Boolean)
      .join(', ');
    
    const hasAmount = subtotal >= gc.threshold;
    const hasProducts = reqProducts.length > 0 && reqProducts.every(reqId => items.some(item => !item.isGift && String(item.productId || item.id) === String(reqId)));

    let isUnlocked = false;
    let progressTextObj = { en: '', fr: '', ar: '' };
    let progressPct = 0;

    if (conditionType === 'amount') {
      isUnlocked = hasAmount;
      if (!isUnlocked) {
        progressPct = Math.min(100, Math.max(0, (subtotal / gc.threshold) * 100));
        const rem = gc.threshold - subtotal;
        progressTextObj = {
          en: 'Add ' + rem + ' DA more to unlock your free gift!',
          fr: 'Ajoutez ' + rem + ' DA pour débloquer votre cadeau !',
          ar: 'أضف ' + rem + ' دج لفتح هديتك!'
        };
      }
    } else if (conditionType === 'products') {
      isUnlocked = hasProducts;
      if (!isUnlocked) {
        progressTextObj = reqNames
          ? {
              en: 'Tip: Add these products: ' + reqNames + ' to unlock this gift!',
              fr: 'Astuce : ajoutez ces produits : ' + reqNames + ' pour débloquer ce cadeau !',
              ar: 'نصيحة: أضف هذه المنتجات: ' + reqNames + ' لفتح هذه الهدية!'
            }
          : {
              en: 'Add the required products to unlock your free gift!',
              fr: 'Ajoutez les produits requis pour débloquer votre cadeau !',
              ar: 'أضف المنتجات المطلوبة لفتح هديتك!'
            };
      }
    } else if (conditionType === 'both') {
      isUnlocked = hasAmount || hasProducts;
      if (!isUnlocked) {
        progressPct = Math.min(100, Math.max(0, (subtotal / gc.threshold) * 100));
        const rem = gc.threshold - subtotal;
        progressTextObj = reqNames
          ? {
              en: 'Tip: Add ' + rem + ' DA or these products: ' + reqNames + ' to unlock this gift!',
              fr: 'Astuce : ajoutez ' + rem + ' DA ou ces produits : ' + reqNames + ' pour débloquer ce cadeau !',
              ar: 'نصيحة: أضف ' + rem + ' دج أو هذه المنتجات: ' + reqNames + ' لفتح هذه الهدية!'
            }
          : {
              en: 'Add ' + rem + ' DA or required products to unlock!',
              fr: 'Ajoutez ' + rem + ' DA ou les produits requis pour débloquer !',
              ar: 'أضف ' + rem + ' دج لفتح هديتك!'
            };
      }
    }

    const pb = document.getElementById('giftProgressBar');
    const pt = document.getElementById('giftProgressText');
    const st = document.getElementById('giftStatusText');
    
    const lang = localStorage.getItem('bybens_lang') || 'en';
    const msg = gc['message' + lang.charAt(0).toUpperCase() + lang.slice(1)] || gc.messageEn || 'Free gift unlocked!';
    
    if (isUnlocked) {
      sec.classList.add('unlocked');
      if (st) st.textContent = msg;
      const _giftClaimed = items.some(i => i && i.isGift);
      if (_giftClaimed) {
        // Already claimed — hide the card, the item row speaks for itself
        sec.style.display = 'none';
        sec.classList.remove('unlocked');
      } else {
        // Unlocked but not claimed — show product info + Claim button
        sec.style.display = 'block';
        const cw = document.getElementById('giftClaimWrap');
        if (cw) cw.classList.remove('hidden');
        const cl = document.getElementById('giftClaimLabel');
        if (cl) {
          if (lang === 'fr') cl.textContent = 'Réclamer mon cadeau';
          else if (lang === 'ar') cl.textContent = 'اطلب هديتك';
          else cl.textContent = 'Claim Free Gift';
        }
      }
    } else {
      sec.classList.remove('unlocked');
      const cw = document.getElementById('giftClaimWrap');
      if (cw) cw.classList.add('hidden');
      if (pb) pb.style.setProperty('--gift-bar-pct', progressPct + '%');
      if (pt) {
        const _tipIcon = '<svg class="gift-tip-icon" viewBox="0 0 24 24" fill="none" stroke="#047857" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/></svg>';
        pt.innerHTML = _tipIcon + '<span>' + escapeHtml(progressTextObj[lang] || progressTextObj.en) + '</span>';
      }
      if (st) {
        if (lang === 'fr') st.textContent = 'Verrouillée';
        else if (lang === 'ar') st.textContent = 'مقفلة';
        else st.textContent = 'Locked';
      }
    }
    
    return isUnlocked ? { prod, gc, variantStr, flavorStr, originalPrice } : false;
  }

  function claimGift() {
    const items = cartGet();
    if (!Array.isArray(items) || items.some(i => i && i.isGift)) return;
    const subtotal = items.filter(i => !i.isGift).reduce((s, i) => s + i.unitPrice * i.qty, 0);
    const giftInfo = typeof updateGiftUI === 'function' ? updateGiftUI(subtotal, items) : null;
    if (!giftInfo) return;
    const { prod, variantStr, flavorStr, originalPrice } = giftInfo;
    items.push({
      productId: prod.id,
      name: prod.name,
      flavor: flavorStr,
      variant: variantStr,
      qty: 1,
      unitPrice: 0,
      originalPrice: originalPrice,
      imageUrl: prod.imageUrl,
      isGift: true
    });
    cartSave(items);
    if (typeof cartUpdateBadge === 'function') cartUpdateBadge();
    renderCheckoutItems();
    const lang = localStorage.getItem('bybens_lang') || 'en';
    const sec = document.getElementById('checkoutGiftSection');
    const cw = document.getElementById('giftClaimWrap');
    if (sec && cw) {
      sec.style.display = 'block';
      sec.classList.add('unlocked');
      const cb = document.getElementById('giftClaimBtn');
      const cm = document.getElementById('giftClaimedMsg');
      const cl = document.getElementById('giftClaimedLabel');
      if (cb) cb.classList.add('hidden');
      if (cm) cm.classList.remove('hidden');
      if (cl) cl.textContent = msgByLang(lang, 'Gift claimed!', 'Cadeau réclamé !', 'تم الحصول على الهدية!');
      setTimeout(() => {
        const it2 = cartGet();
        const sub2 = it2.filter(i => !i.isGift).reduce((s, i) => s + i.unitPrice * i.qty, 0);
        updateGiftUI(sub2, it2);
      }, 1600);
    }
  }

  function msgByLang(lang, en, fr, ar) {
    return lang === 'fr' ? fr : lang === 'ar' ? ar : en;
  }

      /* ══════════════════════════════════════════════════════
         CONFIG
      ══════════════════════════════════════════════════════ */
      const PAGE_LOAD_TIME = Date.now(); // used for bot timing check
      // getInitialData is provided by supabase-client.js
      const CART_KEY = "bybens_cart";
      let _deliveryPrices = [];
      let _hiddenWilayas = [];
      let _allPromos = [];
      let appliedPromos = []; // all validated promo objects (stacked)

      function getDeliveryCost() {
        if (selectedWilayaCode && _deliveryPrices.length) {
          const wilayaObj = WILAYAS[selectedWilayaCode];
          const wilayaName = wilayaObj ? wilayaObj.name.trim().toLowerCase() : "";
          const wilayaNameNorm = wilayaName.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
          const targetCodeNum = parseInt(selectedWilayaCode, 10);

          const row = _deliveryPrices.find((d) => {
            if (!d || !d.wilaya) return false;
            const storedRaw = String(d.wilaya).trim().toLowerCase();
            const storedNorm = storedRaw.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

            // 1. Extract number from stored wilaya (e.g., "06 - Béjaïa" -> 6, "6" -> 6)
            const storedDigitMatch = storedRaw.match(/\b\d+\b/);
            if (storedDigitMatch) {
              const storedNum = parseInt(storedDigitMatch[0], 10);
              if (!isNaN(storedNum) && !isNaN(targetCodeNum) && storedNum === targetCodeNum) {
                return true;
              }
            }

            // 2. String / Name matching (accent insensitive)
            if (storedNorm === wilayaNameNorm || storedNorm === selectedWilayaCode || storedRaw === selectedWilayaCode) {
              return true;
            }

            if (wilayaNameNorm && (storedNorm.includes(wilayaNameNorm) || wilayaNameNorm.includes(storedNorm))) {
              return true;
            }

            return false;
          });
          if (row) return { home: row.homePrice, office: row.officePrice };
        }
        return { home: 0, office: 0 };
      }

      let selectedDelivery = "home";
      let selectedWilayaCode = "";
      let selectedCommuneName = "";
      let _allProducts = [];
        let _giftConfig = null;
      let _allCategories = [];
      let _allSubCategories = [];
      let _bundleId = null;
      let _topSoldIds = [];
      const dropdownState = { wilaya: false, commune: false };

      function computeTopSoldIds(orders, prods) {
        const qty = {};
        orders.forEach(o => (o.items || []).forEach(it => {
          const name = (it.name || '').split(' (')[0].trim().toLowerCase();
          if (name) qty[name] = (qty[name] || 0) + (Number(it.qty) || 1);
        }));
        const top3 = Object.entries(qty).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([n])=>n);
        const ids = [];
        top3.forEach(name => { const p = prods.find(x=>x.name.toLowerCase().trim()===name); if(p&&!ids.includes(p.id))ids.push(p.id); });
        return ids;
      }

      function computeBadge(p, bundleId, topSoldIds) {
        if (Number(p.stock) <= 0) return { type:'oos', label:'OUT OF STOCK' };
        if (topSoldIds && topSoldIds.includes(p.id)) return { type:'hot', label:'HOT' };
        if (bundleId && p.id === bundleId) return { type:'bundle', label:'BUNDLE' };
        if (p.createdAt) { const c=new Date(p.createdAt),n=new Date(); if(c.toDateString()===n.toDateString()) return { type:'new', label:'NEW' }; }
        const disc = p.discount || 0;
        if (disc > 0) return { type:'promo', label:'PROMO' };
        return null;
      }

      /* ══════════════════════════════════════════════════════
         CART HELPERS
      ══════════════════════════════════════════════════════ */
      function cartGet() {
        try {
          return JSON.parse(localStorage.getItem(CART_KEY)) || [];
        } catch {
          return [];
        }
      }
      function cartSave(items) {
        localStorage.setItem(CART_KEY, JSON.stringify(items));
      }
      function cartCount() {
        return cartGet().reduce((s, i) => s + i.qty, 0);
      }
      function cartUpdateBadge() {
        const n = cartCount();
        const b = document.getElementById("cartBadge");
        if (!b) return;
        b.textContent = n;
        b.style.display = n === 0 ? "none" : "";
        const icon = b.parentElement;
        if (icon) {
          icon.classList.remove("cart-pulse");
          void icon.offsetWidth;
          icon.classList.add("cart-pulse");
        }
      }

      /* ══════════════════════════════════════════════════════
         CHECKOUT ITEMS RENDERING
      ══════════════════════════════════════════════════════ */
      function renderCheckoutItems() {
        const items = cartGet();
        const list = document.getElementById("checkoutItemsList");
        if (!list) return;

        if (!items.length) {
          list.innerHTML = `
            <div class="checkout-empty-state">
              <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2">
                <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/>
                <line x1="3" y1="6" x2="21" y2="6"/>
                <path d="M16 10a4 4 0 0 1-8 0"/>
              </svg>
              <p data-i18n="checkout.empty">Your cart is empty</p>
              <a href="/supplements/products" data-i18n="checkout.goShop">Continue Shopping</a>
            </div>`;
          // apply current lang translations
          const t = i18n[currentLang] || i18n.en;
          list.querySelectorAll("[data-i18n]").forEach((el) => {
            const key = el.getAttribute("data-i18n");
            if (t[key]) el.textContent = t[key];
          });
          updateOrderSummary();
          return;
        }


        let subtotal = items.filter(i => !i.isGift).reduce((s, i) => s + i.unitPrice * i.qty, 0);
        
        const giftInfo = typeof updateGiftUI === 'function' ? updateGiftUI(subtotal, items) : null;
        if (giftInfo) {
          // Gift qualifies but is NOT auto-added — the gift card shows a Claim
          // button (hidden automatically once the gift is claimed & in cart).
        } else {
          const giftIdx = items.findIndex(i => i.isGift);
          if (giftIdx !== -1) {
            items.splice(giftIdx, 1);
            cartSave(items);
            renderCheckoutItems();
            return;
          }
        }
        
        // Ensure subtotal still includes gifts (which are 0) just in case
        subtotal = items.reduce((s, i) => s + i.unitPrice * i.qty, 0);


        list.innerHTML =
          items
            .map(
              (item, idx) => {
                if (item.isGift) {
                  return `
          <div class="checkout-item" style="border: 2px dashed #10b981; background: #ecfdf5;">
            <div class="checkout-item-img">
              ${item.imageUrl ? `<img src="${safeImageUrl(Array.isArray(item.imageUrl) ? item.imageUrl[0] : item.imageUrl)}" alt="Gift">` : ''}
            </div>
            <div class="checkout-item-info">
              <div class="checkout-item-name">${escapeHtml(item.name)} <span style="color:#10b981;font-size:12px;margin-left:8px;font-weight:bold;">(FREE GIFT)</span></div>
              ${item.variant || item.flavor ? `<div class="item-meta" style="color:var(--gray-400);font-size:12px;margin-top:2px;">${escapeHtml([item.variant, item.flavor].filter(Boolean).join(' - '))}</div>` : ''}
              ${(() => {
                const req = (Array.isArray(_giftConfig && _giftConfig.requiredProducts) ? _giftConfig.requiredProducts : [])
                  .map(id => { const sp = _allProducts.find(x => String(x.id) === String(id)); return sp ? sp.name : ''; })
                  .filter(Boolean).join(', ');
                if (!req) return '';
                const _lang = localStorage.getItem('bybens_lang') || 'en';
                const tipText = _lang === 'fr'
                  ? 'Astuce : ajoutez ces produits : ' + req + ' pour débloquer ce cadeau !'
                  : _lang === 'ar'
                    ? 'نصيحة: أضف هذه المنتجات: ' + req + ' لفتح هذه الهدية!'
                    : 'Tip: Add these products: ' + req + ' to unlock this gift!';
                const _tipIcon = '<svg class="gift-tip-icon" viewBox="0 0 24 24" fill="none" stroke="#047857" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/></svg>';
                return '<div class="gift-tip-chip">' + _tipIcon + '<span>' + escapeHtml(tipText) + '</span></div>';
              })()}
              <div class="checkout-item-price" style="margin-top: 4px;">
                ${item.originalPrice ? `<del style="color:#9ca3af; margin-right:8px; font-weight:normal; font-size: 13px;">${item.originalPrice.toLocaleString('fr-DZ')} DA</del>` : ''}
                <span style="color:#10b981; font-weight: 800;">0 DA</span>
              </div>
            </div>
            <div class="checkout-item-qty" style="padding-right: 16px; align-items: center; display: flex;">
              <span style="font-weight: bold; color: #10b981;">x1</span>
            </div>
          </div>`;
                }
                return `
          <div class="checkout-item">
            <div class="checkout-item-img">
              ${item.imageUrl ? `<img src="${safeImageUrl(Array.isArray(item.imageUrl) ? item.imageUrl[0] : item.imageUrl)}" alt="${escapeHtml(item.name)}">` : `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="var(--gray-400)" stroke-width="1.2"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 21V9"/></svg>`}
            </div>
            <div class="checkout-item-info">
              <div class="checkout-item-name">${escapeHtml(item.name)}</div>
              ${(()=>{
                const product = _allProducts.find(p => p.id === (item.productId || item.id));
                const flavors = product ? parseField(product.flavors) : [];
                const variants = product ? parseField(product.variants) : [];
                const flavorObjs = flavors.map(f => typeof f === 'object' ? { name: f.name || '', qty: f.qty || 0 } : { name: String(f), qty: 0 }).filter(fo => fo.name);
                // Find currently selected variant index
                const variantLabels = variants.map(v => typeof v === 'object' ? (v.weight ? `${v.weight}${v.unit||''}` : v.label || v.name || '') : String(v));
                const selectedVariantIdx = Math.max(0, variantLabels.indexOf(item.variant));
                const selectedVariant = variants[selectedVariantIdx];
                // Determine if variant has flavorStock
                const hasFlavorStock = selectedVariant && typeof selectedVariant === 'object' && selectedVariant.flavorStock !== undefined;
                const hasOldQty = !hasFlavorStock && flavorObjs.some(fo => fo.qty > 0);
                const isFlavorOOS = (fo) => {
                  if (hasFlavorStock) return selectedVariant.flavorStock[fo.name] !== undefined && selectedVariant.flavorStock[fo.name] <= 0;
                  if (hasOldQty) return fo.qty <= 0;
                  return false;
                };
                // Filter variants with any stock
                const isVariantOOS = (v, i) => {
                  if (typeof v !== 'object') return false;
                  if (v.flavorStock) return Object.values(v.flavorStock).every(qty => Number(qty) <= 0);
                  if (v.stock !== undefined) return Number(v.stock) <= 0; // Check variant's own stock
                  return false;
                };

                let html = '';
                // Show flavor dropdown if there's more than one flavor, even if some are OOS
                if (flavorObjs.length > 1) {
                  html += '<div class="checkout-item-selects">';
                  html += `<select class="checkout-item-select" onchange="checkoutChangeFlavor(${idx}, this.value)" ${flavorObjs.filter(fo => !isFlavorOOS(fo)).length === 0 ? 'disabled' : ''}>`;
                  flavorObjs.forEach(fo => {
                    const oos = isFlavorOOS(fo);
                    html += `<option value="${escapeHtml(fo.name)}" ${item.flavor===fo.name?'selected':''} ${oos ? 'disabled' : ''}>${escapeHtml(fo.name)}${oos ? ' (OOS)' : ''}</option>`;
                  });
                  html += '</select>';
                }
                // Show variant dropdown if there's more than one variant, even if some are OOS
                if (variants.length > 1) {
                  if (html === '') html += '<div class="checkout-item-selects">'; // Start div if not already started by flavors
                  html += `<select class="checkout-item-select" onchange="checkoutChangeVariant(${idx}, this.options[this.selectedIndex].dataset.origIdx)" ${variants.filter((v,i) => !isVariantOOS(v,i)).length === 0 ? 'disabled' : ''}>`;
                  variants.forEach((v, i) => {
                    const label = typeof v === 'object' ? (v.weight ? `${v.weight}${v.unit||''}` : v.label || v.name || '') : String(v);
                    const oos = isVariantOOS(v, i);
                    html += `<option value="${i}" data-orig-idx="${i}" ${item.variant===label?'selected':''} ${oos ? 'disabled' : ''}>${escapeHtml(label)}${oos ? ' (OOS)' : ''}</option>`;
                  });
                    html += '</select>';
                  }
                if (html !== '') html += '</div>'; // Close div if it was opened
                else { // If no dropdowns, fallback to meta parts
                  const metaParts = [item.flavor, item.variant].filter(Boolean);
                  if (metaParts.length) html = `<div class="checkout-item-meta">${escapeHtml(metaParts.join(' · '))}</div>`;
                }
                return html;
              })()}
              <div class="checkout-item-bot">
                <div class="qty-stepper">
                  <button class="qty-btn" onclick="checkoutChangeQty(${idx}, -1)">&#8722;</button>
                  <span class="qty-value">${item.qty}</span>
                  <button class="qty-btn" onclick="checkoutChangeQty(${idx}, 1)">+</button>
                </div>
                <span class="checkout-item-price">${(item.unitPrice * item.qty).toLocaleString("fr-DZ")} DA</span>
                <button class="checkout-item-del" onclick="checkoutRemove(${idx})" aria-label="Remove item">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                  </svg>
                </button>
              </div>
            </div>
          </div>`;
              }
            )
            .join("") + // Append bulk notice HTML here
          getBulkNoticeHTML() +
          `<div class="checkout-subtotal">
            <span data-i18n="checkout.subtotal">Subtotal</span>
            <span>${subtotal.toLocaleString("fr-DZ")} DA</span>
          </div>`;

        // apply lang
        const t = i18n[currentLang] || i18n.en;
        list.querySelectorAll("[data-i18n]").forEach((el) => {
          const key = el.getAttribute("data-i18n");
          if (t[key]) el.textContent = t[key];
        });

        updateOrderSummary();
      }

      function _itemMaxQty(item) {
        const pid = item.productId || item.id;
        const product = _allProducts.find(p => p.id === pid || p.productId === pid);
        if (!product) return 5;
        const variants = parseField(product.variants);
        const variantLabels = variants.map(v => typeof v === 'object' ? (v.weight ? `${v.weight}${v.unit||''}` : v.label || v.name || '') : String(v));
        const vIdx = Math.max(0, variantLabels.indexOf(item.variant));
        const v = variants[vIdx];
        if (v && typeof v === 'object' && v.flavorStock && item.flavor) {
          const s = Number(v.flavorStock[item.flavor]);
          return Math.min(5, isNaN(s) ? 5 : Math.max(1, s));
        }
        const flavorObjs = parseField(product.flavors).map(f => typeof f === 'object' ? { name: f.name || '', qty: f.qty || 0 } : { name: String(f), qty: 0 });
        if (flavorObjs.some(fo => fo.qty > 0) && item.flavor) {
          const fo = flavorObjs.find(f => f.name === item.flavor);
          if (fo) return Math.min(5, Math.max(1, fo.qty));
        }
        const stock = Number(product.stock);
        // Max quantity is 5 for individual items, regardless of stock
        return Math.min(5, isNaN(stock) || stock <= 0 ? 5 : Math.max(1, stock));
      }

      function checkoutChangeQty(idx, delta) {
        const items = cartGet();
        if (!items[idx] || items[idx].isGift) return;
        items[idx].qty = Math.min(_itemMaxQty(items[idx]), Math.max(1, items[idx].qty + delta));
        cartSave(items);
        cartUpdateBadge();
        renderCheckoutItems();
        updateBulkNoticeVisibility();
      }

      function checkoutRemove(idx) {
        const items = cartGet();
        items.splice(idx, 1);
        cartSave(items);
        cartUpdateBadge();
        renderCheckoutItems();
        updateBulkNoticeVisibility();
      }

      function checkoutChangeFlavor(idx, flavorName) {
        const items = cartGet();
        if (!items[idx]) return;
        items[idx].flavor = flavorName;
        // Clamp qty to new flavor stock
        const max = _itemMaxQty(items[idx]);
        let adjusted = false;
        if (items[idx].qty > max) {
          items[idx].qty = Math.max(1, max);
          adjusted = true;
        }
        cartSave(items);
        renderCheckoutItems();
        if (adjusted) {
          const qtyEls = document.querySelectorAll('#checkoutItemsList .qty-value');
          if (qtyEls[idx]) qtyEls[idx].classList.add('qty-adjusted');
        }
        updateBulkNoticeVisibility();
      }

      function checkoutChangeVariant(idx, variantIndex) {
        const items = cartGet();
        if (!items[idx]) return;
        const product = _allProducts.find(p => p.id === (items[idx].productId || items[idx].id));
        if (!product) return;
        const variants = parseField(product.variants);
        const v = variants[variantIndex];
        if (!v) return;
        const base = typeof v === 'object' ? (Number(v.price) || 0) : 0;
        const disc = Number(product.discount) || 0;
        items[idx].unitPrice = disc > 0 ? (disc <= 100 ? Math.max(0, Math.round(base * (1 - disc / 100))) : Math.max(0, Math.round(base - disc))) : base;
        items[idx].variant = typeof v === 'object' ? (v.weight ? `${v.weight}${v.unit||''}` : v.label || v.name || '') : String(v);
        // Clamp qty to new variant stock
        const max = _itemMaxQty(items[idx]);
        let adjusted = false;
        if (items[idx].qty > max) {
          items[idx].qty = Math.max(1, max);
          adjusted = true;
        }
        cartSave(items);
        renderCheckoutItems();
        if (adjusted) {
          const qtyEls = document.querySelectorAll('#checkoutItemsList .qty-value');
          if (qtyEls[idx]) qtyEls[idx].classList.add('qty-adjusted');
        }
        updateBulkNoticeVisibility();
      }

      function updateFreeDeliveryThresholdBanner(subtotal) {
        const threshold = 15000;
        const bannerEl = document.getElementById("freeDeliveryThresholdBanner");
        const msgEl = document.getElementById("fdtMessage");
        const barEl = document.getElementById("fdtBar");
        if (!bannerEl || !msgEl || !barEl) return;

        const lang = currentLang || "en";
        const progressPct = Math.min(100, Math.max(0, (subtotal / threshold) * 100));

        barEl.style.width = progressPct + "%";

        if (subtotal >= threshold) {
          bannerEl.classList.add("unlocked");
          if (lang === "fr") {
            msgEl.innerHTML = "🎉 Félicitations ! Vous bénéficiez de la <strong>LIVRAISON GRATUITE</strong> !";
          } else if (lang === "ar") {
            msgEl.innerHTML = "🎉 مبروك! لقد حصلت على <strong>توصيل مجاني</strong>!";
          } else {
            msgEl.innerHTML = "🎉 Congratulations! You unlocked <strong>FREE DELIVERY</strong>!";
          }
        } else {
          bannerEl.classList.remove("unlocked");
          const needed = threshold - subtotal;
          const formattedNeeded = needed.toLocaleString(lang === "ar" ? "ar-DZ" : "fr-DZ");
          if (lang === "fr") {
            msgEl.innerHTML = `Ajoutez <strong>${formattedNeeded} DA</strong> pour bénéficier de la <strong>LIVRAISON GRATUITE</strong> !`;
          } else if (lang === "ar") {
            msgEl.innerHTML = `أضف <strong>${formattedNeeded} دج</strong> للحصول على <strong>توصيل مجاني</strong>!`;
          } else {
            msgEl.innerHTML = `Add <strong>${formattedNeeded} DA</strong> more to get <strong>FREE DELIVERY</strong>!`;
          }
        }
      }

      function updateOrderSummary() {
        const items = cartGet();
        const summaryList = document.getElementById("summaryItemsList");
        const subtotalEl = document.getElementById("summarySubtotal");
        const deliveryEl = document.getElementById("summaryDelivery");
        const totalEl = document.getElementById("summaryTotal");

        const subtotal = items.reduce((s, i) => s + i.unitPrice * i.qty, 0);
        updateFreeDeliveryThresholdBanner(subtotal);

        const deliveryCost = getDeliveryCost()[selectedDelivery];
        const { discount, freeDelivery } = getPromoDiscount(
          items,
          deliveryCost,
        );

        // 15,000 DA Free Delivery Rule
        const isThresholdFreeDelivery = subtotal >= 15000;
        const isFreeDel = freeDelivery || isThresholdFreeDelivery;

        const deliveryCharge = selectedWilayaCode
          ? isFreeDel
            ? 0
            : deliveryCost
          : 0;
        const total = subtotal + deliveryCharge - discount;

        if (summaryList) {
          if (!items.length) {
            summaryList.innerHTML = "";
          } else {
            summaryList.innerHTML = items
              .map(
                (item) => `
              <div class="order-summary-row">
                <span class="order-summary-label">${escapeHtml(item.name)} × ${item.qty}</span>
                <span class="order-summary-val">${(item.unitPrice * item.qty).toLocaleString("fr-DZ")} DA</span>
              </div>`,
              )
              .join("");
          }
        }

        if (subtotalEl)
          subtotalEl.textContent = subtotal.toLocaleString("fr-DZ") + " DA";

        if (deliveryEl) {
          if (isFreeDel) {
            deliveryEl.textContent = "FREE 🎉 (0 DA)";
          } else {
            deliveryEl.textContent = selectedWilayaCode
              ? `+${deliveryCost.toLocaleString("fr-DZ")} DA (${selectedDelivery === "home" ? "Home" : "Office"})`
              : "Select wilaya";
          }
        }

        const discountRow = document.getElementById("summaryDiscountRow");
        const discountVal = document.getElementById("summaryDiscountVal");
        const discountLabel = document.getElementById("summaryDiscountLabel");
        if (discountRow) {
          if (appliedPromos.length || isThresholdFreeDelivery) {
            discountRow.style.display = "";
            discountLabel.textContent = appliedPromos.length
              ? `Promo (${appliedPromos.map(p => p.code).join(", ")})`
              : "Free Shipping Benefit";
            const parts = [];
            if (discount > 0) parts.push(`−${discount.toLocaleString("fr-DZ")} DA`);
            if (isFreeDel) parts.push("Free delivery");
            discountVal.textContent = parts.join(" + ") || "Applied";
          } else {
            discountRow.style.display = "none";
          }
        }

        if (totalEl)
          totalEl.textContent = total.toLocaleString("fr-DZ") + " DA";
      }

      function updateBulkNoticeVisibility() {
        const items = cartGet();
        const hasBulkItem = items.some(item => item.qty >= 5);
        const bulkNoticeEl = document.getElementById("bulkNoticeInCart");
        if (bulkNoticeEl) {
          bulkNoticeEl.style.display = hasBulkItem ? "flex" : "none";
        }
      }

      // Helper to get bulk notice HTML (for dynamic injection)
      function getBulkNoticeHTML() {
        const t = i18n[currentLang] || i18n.en;
        return `
          <div id="bulkNoticeInCart">
            <a href="https://wa.me/213662269449" target="_blank" class="bulk-notice-content">
              <div class="bulk-notice-icon"><svg width="20" height="20" fill="currentColor" viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/></svg></div>
              <div>
                <span class="bulk-notice-tag" data-i18n="detail.bulkLabel">${t["detail.bulkLabel"]}</span>
                <p class="bulk-notice-msg" data-i18n="detail.bulkNotice">${t["detail.bulkNotice"]}</p>
              </div>
            </a>
          </div>
        `;
      }

      /* ══════════════════════════════════════════════════════
         PROMO CODE
      ══════════════════════════════════════════════════════ */
      function renderPromoTagsCO() {
        const container = document.getElementById("promoTagsCO");
        if (!container) return;
        container.innerHTML = appliedPromos.map((pr) => {
          let label = pr.code;
          if (pr.type === "percent") label += ` (${pr.value}% off)`;
          else if (pr.type === "fixed") label += ` (−${pr.value.toLocaleString("fr-DZ")} DA)`;
          else if (pr.type === "free_delivery") label += " (Free delivery)";
          return `<span style="display:inline-flex;align-items:center;gap:5px;background:#e6f4ec;color:#0a7c3e;border:1px solid #b2dfcc;border-radius:20px;padding:3px 10px;font-size:12px;font-weight:600;">
            ${escapeHtml(label)}
            <button onclick="removePromoCO('${escapeJsAttr(encodeURIComponent(pr.id))}')" style="background:none;border:none;cursor:pointer;color:#0a7c3e;font-size:14px;line-height:1;padding:0;margin-left:2px;">×</button>
          </span>`;
        }).join("");
      }

      function removePromoCO(id) {
        appliedPromos = appliedPromos.filter((pr) => pr.id !== id);
        renderPromoTagsCO();
        const msgEl = document.getElementById("promoMsg");
        if (msgEl) msgEl.textContent = "";
        updateOrderSummary();
      }

      function applyPromo() {
        const input = document.getElementById("promoCode");
        const code = input.value.trim().toUpperCase();
        const msgEl = document.getElementById("promoMsg");
        if (!code) {
          msgEl.style.color = "var(--red)";
          msgEl.textContent = "Please enter a promo code.";
          return;
        }

        // Already applied?
        if (appliedPromos.some((pr) => pr.code.toUpperCase() === code)) {
          msgEl.style.color = "var(--red)";
          msgEl.textContent = "✗ This code is already applied.";
          return;
        }

        const promo = _allPromos.find((pr) => pr.code.toUpperCase() === code);
        if (!promo) {
          msgEl.style.color = "var(--red)";
          msgEl.textContent = "✗ Invalid promo code.";
          return;
        }
        if (promo.status !== "active") {
          msgEl.style.color = "var(--red)";
          msgEl.textContent = "✗ This promo code is no longer active.";
          return;
        }
        if (promo.expiry) {
          const exp = new Date(promo.expiry);
          exp.setHours(23, 59, 59, 999);
          if (exp < new Date()) {
            msgEl.style.color = "var(--red)";
            msgEl.textContent = "✗ This promo code has expired.";
            return;
          }
        }
        if (promo.maxUses && promo.uses >= promo.maxUses) {
          msgEl.style.color = "var(--red)";
          msgEl.textContent = "✗ This promo code has reached its usage limit.";
          return;
        }

        const items = cartGet();
        const eligibleSubtotal = getEligibleSubtotal(items, promo);
        if (eligibleSubtotal === 0) {
          msgEl.style.color = "var(--red)";
          msgEl.textContent = promo.type === "free_delivery"
            ? "✗ This code is not valid for your cart."
            : "✗ No products in your cart are linked to this promo code.";
          return;
        }

        const fullSubtotal = items.reduce((s, i) => s + i.unitPrice * i.qty, 0);
        if (promo.minOrder && fullSubtotal < promo.minOrder) {
          msgEl.style.color = "var(--red)";
          msgEl.textContent = `✗ Minimum order of ${promo.minOrder.toLocaleString("fr-DZ")} DA required.`;
          return;
        }

        // All checks passed — add to stack
        appliedPromos.push(promo);
        input.value = "";
        msgEl.style.color = "#0a7c3e";
        if (promo.type === "percent")
          msgEl.textContent = `✓ Code applied! ${promo.value}% off eligible items`;
        else if (promo.type === "fixed")
          msgEl.textContent = `✓ Code applied! −${promo.value.toLocaleString("fr-DZ")} DA`;
        else if (promo.type === "free_delivery")
          msgEl.textContent = "✓ Code applied! Free delivery";
        renderPromoTagsCO();
        updateOrderSummary();
      }

      function _productAcceptsPromo(product, promo) {
        if (!promo) return false;

        // If promo is storewide / global (applyToAll === true or apply_to_all === true), it applies to ALL products!
        const isStorewide =
          promo.applyToAll === true ||
          String(promo.applyToAll).toUpperCase() === "TRUE" ||
          promo.apply_to_all === true ||
          String(promo.apply_to_all).toUpperCase() === "TRUE";

        if (isStorewide) return true;

        if (!product) return false;

        const allowPromo = product.allowPromo !== false && String(product.allowPromo).toUpperCase() !== "FALSE";
        if (!allowPromo) return false;

        if (product.promoCodeIds && product.promoCodeIds.length > 0) {
          return product.promoCodeIds.includes(promo.id);
        }

        return true;
      }

      function getEligibleSubtotal(items, promo) {
        const fullSubtotal = items.reduce((s, item) => s + item.unitPrice * item.qty, 0);
        if (!promo) return 0;

        const isStorewide =
          promo.applyToAll === true ||
          String(promo.applyToAll).toUpperCase() === "TRUE" ||
          promo.apply_to_all === true ||
          String(promo.apply_to_all).toUpperCase() === "TRUE";

        if (isStorewide) return fullSubtotal;

        if (!_allProducts.length) return fullSubtotal;

        if (promo.type === "free_delivery") {
          const linkedProductIds = new Set(
            _allProducts
              .filter((p) => {
                const allowPromo = p.allowPromo !== false && String(p.allowPromo).toUpperCase() !== "FALSE";
                return allowPromo && p.promoCodeIds && p.promoCodeIds.length > 0 && p.promoCodeIds.includes(promo.id);
              })
              .map((p) => p.id)
          );
          if (linkedProductIds.size === 0) return fullSubtotal;
          const hasEligible = items.some((item) => linkedProductIds.has(item.productId));
          return hasEligible ? fullSubtotal : 0;
        }

        return items.reduce((s, item) => {
          const product = _allProducts.find((p) => p.id === item.productId);
          if (!_productAcceptsPromo(product, promo)) return s;
          return s + item.unitPrice * item.qty;
        }, 0);
      }

      function getPromoDiscount(items, deliveryCost) {
        if (!appliedPromos.length) return { discount: 0, freeDelivery: false };
        let discount = 0;
        let freeDelivery = false;
        const subtotal = items.reduce((s, i) => s + i.unitPrice * i.qty, 0);
        for (const pr of appliedPromos) {
          if (pr.type === "free_delivery") { freeDelivery = true; continue; }
          const eligible = getEligibleSubtotal(items, pr);
          if (pr.type === "percent") discount += Math.round(eligible * (pr.value / 100));
          else if (pr.type === "fixed") discount += Math.min(pr.value, eligible);
        }
        discount = Math.min(discount, subtotal);
        return { discount, freeDelivery };
      }

      /* ══════════════════════════════════════════════════════
         DELIVERY
      ══════════════════════════════════════════════════════ */
      function selectDelivery(type) {
        selectedDelivery = type;
        document
          .getElementById("deliveryHome")
          .classList.toggle("active", type === "home");
        document
          .getElementById("deliveryOffice")
          .classList.toggle("active", type === "office");
        updateOrderSummary();
      }

      /* ══════════════════════════════════════════════════════
         CART DRAWER
      ══════════════════════════════════════════════════════ */
      let _cartOpen = false;
      function toggleCart() {
        _cartOpen = !_cartOpen;
        document
          .getElementById("cartDrawer")
          .classList.toggle("open", _cartOpen);
        document
          .getElementById("cartOverlay")
          .classList.toggle("open", _cartOpen);
        document.body.style.overflow = _cartOpen ? "hidden" : "";
        if (_cartOpen) _renderCartDrawer();
      }
      function _renderCartDrawer() {
        const items = cartGet();
        const count = items.reduce((s, i) => s + i.qty, 0);
        const total = items.reduce((s, i) => s + i.unitPrice * i.qty, 0);
        document.getElementById("cartDrawerCount").textContent =
          `${count} item${count !== 1 ? "s" : ""}`;
        document.getElementById("cartDrawerTotal").textContent =
          total.toLocaleString();
        const body = document.getElementById("cartDrawerBody");
        if (!items.length) {
          body.innerHTML = `<div class="cart-empty-state"><svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg><p>Your cart is empty</p></div>`;
          return;
        }
        body.innerHTML = items
          .map(
            (item, idx) => `
          <div class="cart-row">
            <div class="cart-row-img">${item.imageUrl ? `<img src="${safeImageUrl(Array.isArray(item.imageUrl) ? item.imageUrl[0] : item.imageUrl)}" alt="${escapeHtml(item.name)}">` : ""}</div>
            <div class="cart-row-info">
              <div class="cart-row-name">${escapeHtml(item.name)}</div>
              <div class="cart-row-meta">${escapeHtml([item.flavor, item.variant].filter(Boolean).join(" · "))}</div>
              <div class="cart-row-bot">
                <div class="ciq">
                  <button class="ciq-btn" onclick="cartQty(${idx},-1)">&#8722;</button>
                  <span class="ciq-val">${item.qty}</span>
                  <button class="ciq-btn" onclick="cartQty(${idx},1)">+</button>
                </div>
                <span class="cart-row-price">${(item.unitPrice * item.qty).toLocaleString()} DA</span>
              </div>
            </div>
            <button class="cart-row-del" onclick="cartRemove(${idx})" aria-label="Remove">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>`,
          )
          .join("");
      }
      function cartQty(idx, d) {
        const items = cartGet();
        if (!items[idx] || items[idx].isGift) return;
        items[idx].qty = Math.min(_itemMaxQty(items[idx]), Math.max(1, items[idx].qty + d));
        cartSave(items);
        cartUpdateBadge();
        _renderCartDrawer();
        renderCheckoutItems();
      }
      function cartRemove(idx) {
        const items = cartGet();
        items.splice(idx, 1);
        cartSave(items);
        cartUpdateBadge();
        _renderCartDrawer();
        renderCheckoutItems();
      }
      function cartCheckout() {
        // Already on checkout — just close the drawer
        if (_cartOpen) toggleCart();
      }

      /* ══════════════════════════════════════════════════════
         CATEGORY NAV
      ══════════════════════════════════════════════════════ */
      function renderCatNav(cats, subs) {
        const inner = document.getElementById("catNavInner");
        const mobile = document.getElementById("mobileCatItems");
        if (!inner || !mobile) return;
        let dHTML = "",
          mHTML = "";
        cats.forEach((cat) => {
          const catSubs = subs.filter(
            (s) =>
              Array.isArray(s.categoryIds) && s.categoryIds.includes(cat.id),
          );
          if (catSubs.length > 0) {
            dHTML += `<div class="cat-item">
              <a href="/supplements/products" class="cat-link">
                ${escapeHtml(cat.name)}
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m6 9 6 6 6-6"/></svg>
              </a>
              <div class="dropdown">
                ${catSubs.map((s) => `<a href="/supplements/products?sub=${encodeURIComponent(s.name)}">${escapeHtml(s.name)}</a>`).join("")}
              </div>
            </div>`;
            mHTML += `<div class="m-cat-item">
              <button class="m-cat-toggle" onclick="toggleMobileCat(this)">
                ${escapeHtml(cat.name)} <span class="m-arrow">›</span>
              </button>
              <div class="m-sub">
                ${catSubs.map((s) => `<a href="/supplements/products?sub=${encodeURIComponent(s.name)}" class="m-sub-link">${escapeHtml(s.name)}</a>`).join("")}
              </div>
            </div>`;
          } else {
            dHTML += `<div class="cat-item"><a href="/supplements/products" class="cat-link">${escapeHtml(cat.name)}</a></div>`;
            mHTML += `<a href="/supplements/products" class="mobile-nav-link">${escapeHtml(cat.name)}</a>`;
          }
        });
        inner.innerHTML = dHTML;
        // inject before the language section in mobile menu
        const mobileCatItems = document.getElementById("mobileCatItems");
        if (mobileCatItems) mobileCatItems.innerHTML = mHTML;
      }

      var _wlStart = Date.now();
      function hideLoader() {
        var s = document.getElementById('dataSpinner');
        if (s) s.style.display = 'none';
        var l = document.getElementById('pageLoader');
        if (!l || l._exiting) return;
        sessionStorage.setItem('bb_wl', '1');
        var delay = Math.max(0, 1600 - (Date.now() - _wlStart));
        setTimeout(function() {
          l._exiting = true;
          l.classList.add('wl-exit');
          setTimeout(function() { l.classList.add('hidden'); }, 700);
        }, delay);
      }

      /* ══════════════════════════════════════════════════════
         DATA LOADING
      ══════════════════════════════════════════════════════ */
      async function loadData() {
        try {
          const res = await getInitialData();
          if (!res || !res.success) throw new Error("getInitialData failed");
          _allCategories = res.categories || [];
          _allSubCategories = res.subCategories || [];
          _deliveryPrices = res.deliveryPrices || [];
          _allProducts = res.products || [];
            _giftConfig = res.giftConfig || null;
          if (_giftConfig) {
            console.info("[GiftConfig]", JSON.stringify({
              enabled: _giftConfig.enabled,
              conditionType: _giftConfig.conditionType,
              requiredProducts: _giftConfig.requiredProducts,
              threshold: _giftConfig.threshold,
              productId: _giftConfig.productId,
              flavor: _giftConfig.flavor
            }));
          }
          _allPromos = res.promos || [];
          _hiddenWilayas = [];
          if (Array.isArray(res.settings)) {
            const hRow = res.settings.find((s) => s.key === "hidden_wilayas");
            if (hRow && hRow.value) {
              try { _hiddenWilayas = JSON.parse(hRow.value); } catch(e) {}
            }
          }
          const bundle = res.bundle || {};
          // Max quantity is 5 for individual items, regardless of stock
          if (bundle.bundleId) _bundleId = bundle.bundleId;
          if (Array.isArray(res.orders)) _topSoldIds = computeTopSoldIds(res.orders, _allProducts);
          renderCatNav(_allCategories, _allSubCategories);
          renderCheckoutItems();
          renderAlsoLike();

          // ── Footer categories (max 6) ──
          const footerList = document.getElementById("footerCategoryList");
          if (footerList) {
            footerList.innerHTML = _allCategories
              .slice(0, 6)
              .map((cat) => `<li><a href="/supplements/products?cat=${encodeURIComponent(cat.id)}">${escapeHtml(cat.name)}</a></li>`)
              .join("");
          }
        } catch (err) {
          console.error("Failed to load data:", err);
        }
        hideLoader();
        populateWilayas();
      }

      function renderAlsoLike() {
        const grid = document.getElementById("alsoLikeGrid");
        if (!grid || !_allProducts.length) return;
        const others = _allProducts.filter((p) => p.status !== "inactive" && Number(p.stock) > 0);
        const picked = others
          .map((p) => ({ p, sort: Math.random() }))
          .sort((a, b) => a.sort - b.sort)
          .slice(0, 4)
          .map((x) => x.p);

        grid.innerHTML = picked
          .map((p) => {
            const variants = parseField(p.variants);
            const basePrice = (variants.length > 0 && Number(variants[0].price)) ? Number(variants[0].price) : (Number(p.price) || 0);
            const discount = Number(p.discount) || 0;
            let currentPrice = basePrice;
            let saveLabel = null;
            if (discount > 0) {
              if (discount <= 100) {
                currentPrice = Math.max(0, Math.round(basePrice * (1 - discount / 100)));
                saveLabel = `-${discount}%`;
              } else {
                currentPrice = Math.max(0, Math.round(basePrice - discount));
                saveLabel = `-${discount.toLocaleString('fr-DZ')} DA`;
              }
            }
            const oldPrice = (discount > 0 && basePrice > currentPrice) ? basePrice : null;

            const _alsoImgs = Array.isArray(p.imageUrl) ? p.imageUrl : (p.imageUrl ? [p.imageUrl] : []);
            const img = _alsoImgs[0]
              ? `<img src="${safeImageUrl(_alsoImgs[0])}" alt="${escapeHtml(p.name)}" class="img-primary" loading="lazy" decoding="async" />${_alsoImgs[1] ? `<img src="${safeImageUrl(_alsoImgs[1])}" alt="${escapeHtml(p.name)}" class="img-hover" loading="lazy" decoding="async" />` : ""}`
              : `<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--gray-200)" stroke-width="1"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 21V9"/></svg>`;
            const badge = computeBadge(p, _bundleId, _topSoldIds);
            return `
            <div class="also-card" onclick="window.location.href='/supplements/product-detail?id=${escapeJsAttr(encodeURIComponent(p.id))}'" style="cursor:pointer">
              <div class="also-card-img">${img}${badge ? `<span class="product-badge badge-${badge.type}">${badge.label}</span>` : ''}${saveLabel ? `<span class="product-badge badge-promo" style="top:auto;bottom:10px;left:10px;">${saveLabel}</span>` : ''}</div>
              <div class="also-card-body">
                <div class="also-card-name">${escapeHtml(p.name)}</div>
                <div style="display:flex; align-items:baseline; gap:8px; direction:ltr;">
                  <div class="also-card-price">${currentPrice.toLocaleString("fr-DZ")} DA</div>
                  ${oldPrice ? `<span style="font-size:12px; color:var(--gray-400); text-decoration:line-through;">${oldPrice.toLocaleString("fr-DZ")} DA</span>` : ""}
                </div>
                <div class="also-card-actions">
                  ${Number(p.stock) <= 0
                    ? `<button class="also-btn-cart" disabled style="opacity:0.45;cursor:not-allowed">Out of Stock</button>`
                    : `<button class="also-btn-cart" onclick="event.stopPropagation();openAddToCartModal('${escapeJsAttr(encodeURIComponent(p.id))}')">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
                    Add to Cart
                  </button>`}
                  <button class="also-btn-buy" onclick="event.stopPropagation();window.location.href='/supplements/product-detail?id=${escapeJsAttr(encodeURIComponent(p.id))}'">
                    Buy Now
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="m9 18 6-6-6-6"/></svg>
                  </button>
                </div>
              </div>
            </div>`;
          })
          .join("");
      }

      /* ── ADD-TO-CART MODAL (also-like) ── */
      let _atcProduct = null, _atcQty = 1, _atcFlavor = "", _atcVariantIdx = 0, _atcFlavorObjs = [];
      function _atcRenderFlavorOptions() {
        const p = _atcProduct;
        if (!p || !_atcFlavorObjs.length) return;
        const variants = typeof p.variants === "string" ? JSON.parse(p.variants) : (p.variants || []);
        const v = variants[_atcVariantIdx];
        const hasFlavorStock = v && typeof v === "object" && v.flavorStock !== undefined;
        const hasOldQty = !hasFlavorStock && _atcFlavorObjs.some(fo => fo.qty > 0);
        const isOOS = (fo) => {
          if (hasFlavorStock) return v.flavorStock[fo.name] !== undefined && v.flavorStock[fo.name] <= 0;
          if (hasOldQty) return fo.qty <= 0;
          return false;
        };
        const firstAvail = _atcFlavorObjs.find(fo => !isOOS(fo)) || _atcFlavorObjs[0];
        if (!_atcFlavor || isOOS({ name: _atcFlavor })) _atcFlavor = firstAvail.name;
        document.getElementById("atcFlavorOptions").innerHTML = _atcFlavorObjs.map(fo => {
          const oos = isOOS(fo);
          const active = fo.name === _atcFlavor;
          return `<button class="atc-option${active ? " active" : ""}" ${oos ? 'disabled style="opacity:.4;cursor:not-allowed;text-decoration:line-through;"' : `onclick="atcPickFlavor(this,'${escapeJsAttr(fo.name)}')"`}>${escapeHtml(fo.name)}${oos ? " (OOS)" : ""}</button>`;
        }).join("");
      }
      function openAddToCartModal(productId) {
        const p = _allProducts.find(x => String(x.id) === String(productId)); if (!p) return;
        if (Number(p.stock) <= 0) return;
        _atcProduct = p; _atcQty = 1; _atcFlavor = ""; _atcVariantIdx = 0;
        const _atcImg0 = Array.isArray(p.imageUrl) ? p.imageUrl[0] : p.imageUrl;
        document.getElementById("atcImg").innerHTML = _atcImg0
          ? `<img src="${safeImageUrl(_atcImg0)}" alt="${escapeHtml(p.name)}">`
          : `<svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 21V9"/></svg>`;
        document.getElementById("atcName").textContent = p.name;
        _atcRefreshPrice();
        _atcFlavorObjs = (typeof p.flavors === "string" ? JSON.parse(p.flavors) : (p.flavors || []))
          .map(f => typeof f === "object" ? { name: f.name || f.label || "", qty: f.qty || 0 } : { name: String(f), qty: 0 })
          .filter(fo => fo.name);
        document.getElementById("atcFlavorSection").style.display = _atcFlavorObjs.length ? "" : "none";
        _atcRenderFlavorOptions();
        const variants = typeof p.variants === "string" ? JSON.parse(p.variants) : (p.variants || []);
        const weightSec = document.getElementById("atcWeightSection");
        if (variants.length) {
          document.getElementById("atcWeightOptions").innerHTML = variants.map((v, i) => {
            const lbl = typeof v === "object" ? (v.weight ? `${v.weight}${v.unit||""}` : v.label || v.name || `Option ${i+1}`) : String(v);
            return `<button class="atc-option${i===0?" active":""}" onclick="atcPickVariant(this,${i})">${escapeHtml(lbl)}</button>`;
          }).join("");
          weightSec.style.display = "";
        } else { weightSec.style.display = "none"; }
        document.getElementById("atcQtyVal").textContent = 1;
        document.getElementById("atcOverlay").classList.add("open");
        document.body.style.overflow = "hidden";
      }
      function _atcRefreshPrice() {
        const p = _atcProduct; if (!p) return;
        const variants = typeof p.variants === "string" ? JSON.parse(p.variants) : (p.variants || []);
        const v = variants[_atcVariantIdx];
        const base = (v && typeof v === "object" && Number(v.price)) ? Number(v.price) : (Number(p.price) || 0);
        const disc = Number(p.discount) || 0;
        let final = base;
        if (disc > 0) {
          final = disc <= 100 ? Math.max(0, Math.round(base * (1 - disc/100))) : Math.max(0, Math.round(base - disc));
        }
        document.getElementById("atcPrice").textContent = final > 0 ? `${final.toLocaleString()} DA` : "";
      }
      function atcPickFlavor(btn, f) {
        document.querySelectorAll("#atcFlavorOptions .atc-option").forEach(b => b.classList.remove("active"));
        btn.classList.add("active"); _atcFlavor = f;
      }
      function atcPickVariant(btn, idx) {
        document.querySelectorAll("#atcWeightOptions .atc-option").forEach(b => b.classList.remove("active"));
        btn.classList.add("active"); _atcVariantIdx = idx; _atcRefreshPrice();
        _atcRenderFlavorOptions();
      }
      function _atcCurrentFlavorQty() {
        const p = _atcProduct;
        if (!p) return 5;
        const variants = typeof p.variants === "string" ? JSON.parse(p.variants) : (p.variants || []);
        const v = variants[_atcVariantIdx];
        if (v && typeof v === "object" && v.flavorStock && _atcFlavor) return Number(v.flavorStock[_atcFlavor]) || 0;
        if (!_atcFlavorObjs.length || !_atcFlavorObjs.some(fo => fo.qty > 0)) return Number(p.stock) || 5;
        const fo = _atcFlavorObjs.find(f => f.name === _atcFlavor);
        return fo ? fo.qty : 1;
      }
      function atcChangeQty(d) { const maxQty = Math.min(5, _atcCurrentFlavorQty()); _atcQty = Math.min(maxQty, Math.max(1, _atcQty + d)); document.getElementById("atcQtyVal").textContent = _atcQty; }
      function closeAddToCartModal() { document.getElementById("atcOverlay").classList.remove("open"); document.body.style.overflow = ""; }
      function confirmAddToCart() {
        const p = _atcProduct; if (!p) return;
        const variants = typeof p.variants === "string" ? JSON.parse(p.variants) : (p.variants || []);
        const v = variants[_atcVariantIdx];
        const base = (v && typeof v === "object" && Number(v.price)) ? Number(v.price) : (Number(p.price) || 0);
        const disc = Number(p.discount) || 0;
        let unitPrice = base;
        if (disc > 0) {
          unitPrice = disc <= 100 ? Math.max(0, Math.round(base * (1 - disc/100))) : Math.max(0, Math.round(base - disc));
        }
        const variantLabel = v ? (typeof v === "object" ? (v.weight ? `${v.weight}${v.unit||""}` : v.label || v.name || "") : String(v)) : "";
        const items = cartGet();
        const existing = items.find(i => i.productId === p.id && i.flavor === _atcFlavor && i.variant === variantLabel);
        if (existing) { existing.qty = Math.min(_itemMaxQty(existing), existing.qty + _atcQty); }
        else { items.push({ productId: p.id, name: p.name, imageUrl: (Array.isArray(p.imageUrl) ? p.imageUrl[0] : p.imageUrl) || "", unitPrice, qty: _atcQty, flavor: _atcFlavor, variant: variantLabel }); }
        cartSave(items); cartUpdateBadge(); renderCheckoutItems(); closeAddToCartModal();
        if (!_cartOpen) toggleCart(); else _renderCartDrawer();
      }

                        const WILAYAS = {
        "01": {
          name: "Adrar",
          communes: [
            "Adrar",
            "Akabli",
            "Aoulef",
            "Bouda",
            "Fenoughil",
            "In Zghmir",
            "Ouled Ahmed Timmi",
            "Reggane",
            "Sali",
            "Sebaa",
            "Tamantit",
            "Tamest",
            "Timekten",
            "Tit",
            "Tsabit",
            "Zaouiet Kounta",
          ],
        },
        "02": {
          name: "Chlef",
          communes: [
            "Abou El Hassan",
            "Ain Merane",
            "Benairia",
            "Beni Bouattab",
            "Beni Haoua",
            "Beni Rached",
            "Boukadir",
            "Bouzeghaia",
            "Breira",
            "Chettia",
            "Chlef",
            "Dahra",
            "El Hadjadj",
            "El Karimia",
            "El Marsa",
            "Harchoun",
            "Herenfa",
            "Labiod Medjadja",
            "Moussadek",
            "Oued Fodda",
            "Oued Goussine",
            "Oued Sly",
            "Ouled Abbes",
            "Ouled Ben Abdelkader",
            "Ouled Fares",
            "Oum Drou",
            "Sendjas",
            "Sidi Abderrahmane",
            "Sidi Akkacha",
            "Sobha",
            "Tadjena",
            "Talassa",
            "Taougrite",
            "Tenes",
            "Zeboudja",
          ],
        },
        "03": {
          name: "Laghouat",
          communes: [
            "Aflou",
            "Ain Madhi",
            "Ain Sidi Ali",
            "Beidha",
            "Benacer Benchohra",
            "Brida",
            "El Assafia",
            "El Ghicha",
            "El Haouaita",
            "Gueltat Sidi Saad",
            "Hadj Mechri",
            "Hassi Delaa",
            "Hassi R'mel",
            "Kheneg",
            "Ksar El Hirane",
            "Laghouat",
            "Oued M'zi",
            "Oued Morra",
            "Sebgag",
            "Sidi Bouzid",
            "Sidi Makhlouf",
            "Tadjemout",
            "Tadjrouna",
            "Taouiala",
          ],
        },
        "04": {
          name: "Oum El Bouaghi",
          communes: [
            "Ain Babouche",
            "Ain Beida",
            "Ain Diss",
            "Ain Fekroune",
            "Ain Kercha",
            "Ain M'lila",
            "Ain Zitoun",
            "Behir Chergui",
            "Berriche",
            "Bir Chouhada",
            "Dhala",
            "El Amiria",
            "El Belala",
            "El Djazia",
            "El Fedjoudj Boughrara Sa",
            "El Harmilia",
            "Fkirina",
            "Hanchir Toumghani",
            "Ksar Sbahi",
            "Meskiana",
            "Oued Nini",
            "Ouled Gacem",
            "Ouled Hamla",
            "Ouled Zouai",
            "Oum El Bouaghi",
            "Rahia",
            "Sigus",
            "Souk Naamane",
            "Zorg",
          ],
        },
        "05": {
          name: "Batna",
          communes: [
            "Ain Djasser",
            "Ain Touta",
            "Ain Yagout",
            "Arris",
            "Azil Abedelkader",
            "Barika",
            "Batna",
            "Beni Foudhala El Hakania",
            "Bitam",
            "Boulhilat",
            "Boumagueur",
            "Boumia",
            "Bouzina",
            "Chemora",
            "Chir",
            "Djerma",
            "Djezzar",
            "El Hassi",
            "El Madher",
            "Fesdis",
            "Foum Toub",
            "Ghassira",
            "Gosbat",
            "Guigba",
            "Hidoussa",
            "Ichmoul",
            "Inoughissen",
            "Kimmel",
            "Ksar Bellezma",
            "Larbaa",
            "Lazrou",
            "Lemsane",
            "M Doukal",
            "Maafa",
            "Menaa",
            "Merouana",
            "N Gaous",
            "Oued Chaaba",
            "Oued El Ma",
            "Oued Taga",
            "Ouled Ammar",
            "Ouled Aouf",
            "Ouled Fadel",
            "Ouled Sellem",
            "Ouled Si Slimane",
            "Ouyoun El Assafir",
            "Rahbat",
            "Ras El Aioun",
            "Sefiane",
            "Seggana",
            "Seriana",
            "T Kout",
            "Talkhamt",
            "Taxlent",
            "Tazoult",
            "Teniet El Abed",
            "Tighanimine",
            "Tigharghar",
            "Tilatou",
            "Timgad",
            "Zanet El Beida",
          ],
        },
        "06": {
          name: "Bejaia",
          communes: [
            "Adekar",
            "Ait R'zine",
            "Ait Smail",
            "Akbou",
            "Akfadou",
            "Amalou",
            "Amizour",
            "Aokas",
            "Barbacha",
            "Bejaia",
            "Beni Dejllil",
            "Beni K'sila",
            "Beni Mallikeche",
            "Benimaouche",
            "Boudjellil",
            "Bouhamza",
            "Boukhelifa",
            "Chellata",
            "Chemini",
            "Darghina",
            "Dra El Caid",
            "El Kseur",
            "Fenaia Il Maten",
            "Feraoun",
            "Ighil Ali",
            "Ighram",
            "Kendira",
            "Kherrata",
            "Leflaye",
            "M'cisna",
            "Melbou",
            "Oued Ghir",
            "Ouzellaguene",
            "Seddouk",
            "Sidi Aich",
            "Sidi Ayad",
            "Smaoun",
            "Souk El Tenine",
            "Souk Oufella",
            "Tala Hamza",
            "Tamokra",
            "Tamridjet",
            "Taourit Ighil",
            "Taskriout",
            "Tazmalt",
            "Tibane",
            "Tichy",
            "Tifra",
            "Timezrit",
            "Tinebdar",
            "Tizi N'berber",
            "Toudja",
          ],
        },
        "07": {
          name: "Biskra",
          communes: [
            "Ain Naga",
            "Ain Zaatout",
            "Biskra",
            "Bordj Ben Azzouz",
            "Bouchagroun",
            "Branis",
            "Chetma",
            "Djemorah",
            "El Feidh",
            "El Ghrous",
            "El Hadjab",
            "El Haouch",
            "El Kantara",
            "El Outaya",
            "Foughala",
            "Khenguet Sidi Nadji",
            "Lichana",
            "Lioua",
            "M'chouneche",
            "M'lili",
            "Mekhadma",
            "Meziraa",
            "Oumache",
            "Ourlal",
            "Sidi Okba",
            "Tolga",
            "Zeribet El Oued",
          ],
        },
        "08": {
          name: "Bechar",
          communes: [
            "Abadla",
            "Bechar",
            "Beni Ounif",
            "Boukais",
            "Erg Ferradj",
            "Kenadsa",
            "Lahmar",
            "Mechraa H.boumediene",
            "Meridja",
            "Mogheul",
            "Taghit",
          ],
        },
        "09": {
          name: "Blida",
          communes: [
            "Ain Romana",
            "Beni Mered",
            "Beni Tamou",
            "Benkhelil",
            "Blida",
            "Bouarfa",
            "Boufarik",
            "Bougara",
            "Bouinan",
            "Chebli",
            "Chiffa",
            "Chrea",
            "Djebabra",
            "El Affroun",
            "Guerrouaou",
            "Hammam Melouane",
            "Larbaa",
            "Meftah",
            "Mouzaia",
            "Oued Djer",
            "Oued El Alleug",
            "Ouled Slama",
            "Ouled Yaich",
            "Souhane",
            "Souma",
          ],
        },
        "10": {
          name: "Bouira",
          communes: [
            "Aghbalou",
            "Ahl El Ksar",
            "Ain Bessem",
            "Ain El Hadjar",
            "Ain Laloui",
            "Ain Turk",
            "Ait Laaziz",
            "Aomar",
            "Bechloul",
            "Bir Ghbalou",
            "Bordj Okhriss",
            "Bouderbala",
            "Bouira",
            "Boukram",
            "Chorfa",
            "Dechmia",
            "Dirah",
            "Djebahia",
            "El Adjiba",
            "El Asnam",
            "El Hachimia",
            "El Hakimia",
            "El Khabouzia",
            "El Mokrani",
            "Guerrouma",
            "Hadjera Zerga",
            "Haizer",
            "Hanif",
            "Kadiria",
            "Lakhdaria",
            "M Chedallah",
            "Maala",
            "Mamora",
            "Mezdour",
            "Oued El Berdi",
            "Ouled Rached",
            "Raouraoua",
            "Ridane",
            "Saharidj",
            "Souk El Khemis",
            "Sour El Ghozlane",
            "Taghzout",
            "Taguedite",
            "Taourirt",
            "Z'barbar",
          ],
        },
        "11": {
          name: "Tamanrasset",
          communes: [
            "Abalessa",
            "Ain Amguel",
            "Idles",
            "Tamanrasset",
            "Tazrouk",
          ],
        },
        "12": {
          name: "Tebessa",
          communes: [
            "Ain Zerga",
            "Bedjene",
            "Bekkaria",
            "Bir Dheheb",
            "Bir El Ater",
            "Bir Mokkadem",
            "Boukhadra",
            "Boulhaf Dyr",
            "Cheria",
            "El Aouinet",
            "El Houidjbet",
            "El Kouif",
            "El Malabiod",
            "El Meridj",
            "El Mezeraa",
            "El Ogla",
            "El Ogla El Malha",
            "Ferkane",
            "Guorriguer",
            "Hammamet",
            "Morssot",
            "Negrine",
            "Ouenza",
            "Oum Ali",
            "Saf Saf El Ouesra",
            "Stah Guentis",
            "Tebessa",
            "Telidjen",
          ],
        },
        "13": {
          name: "Tlemcen",
          communes: [
            "Ain Fettah",
            "Ain Fezza",
            "Ain Ghoraba",
            "Ain Kebira",
            "Ain Nehala",
            "Ain Tallout",
            "Ain Youcef",
            "Amieur",
            "Azails",
            "Bab El Assa",
            "Beni Bahdel",
            "Beni Boussaid",
            "Beni Khaled",
            "Beni Mester",
            "Beni Ouarsous",
            "Beni Smiel",
            "Beni Snous",
            "Bensekrane",
            "Bouhlou",
            "Bouihi",
            "Chetouane",
            "Dar Yaghmouracene",
            "Djebala",
            "El Aricha",
            "El Fehoul",
            "El Gor",
            "Fellaoucene",
            "Ghazaouet",
            "Hammam Boughrara",
            "Hennaya",
            "Honaine",
            "Maghnia",
            "Mansourah",
            "Marsa Ben M'hidi",
            "Msirda Fouaga",
            "Nedroma",
            "Oued Chouly",
            "Ouled Mimoun",
            "Ouled Riyah",
            "Remchi",
            "Sabra",
            "Sebbaa Chioukh",
            "Sebdou",
            "Sidi Abdelli",
            "Sidi Djilali",
            "Sidi Medjahed",
            "Souahlia",
            "Souani",
            "Souk Tleta",
            "Terny Beni Hediel",
            "Tianet",
            "Tlemcen",
            "Zenata",
          ],
        },
        "14": {
          name: "Tiaret",
          communes: [
            "Ain Bouchekif",
            "Ain Deheb",
            "Ain El Hadid",
            "Ain Kermes",
            "Ain Zarit",
            "Bougara",
            "Chehaima",
            "Dahmouni",
            "Djebilet Rosfa",
            "Djillali Ben Amar",
            "Faidja",
            "Frenda",
            "Guertoufa",
            "Hamadia",
            "Ksar Chellala",
            "Madna",
            "Mahdia",
            "Mechraa Safa",
            "Medrissa",
            "Medroussa",
            "Meghila",
            "Mellakou",
            "Nadorah",
            "Naima",
            "Oued Lilli",
            "Rahouia",
            "Rechaiga",
            "Sebaine",
            "Sebt",
            "Serghine",
            "Si Abdelghani",
            "Sidi Abderrahmane",
            "Sidi Ali Mellal",
            "Sidi Bakhti",
            "Sidi Hosni",
            "Sougueur",
            "Tagdemt",
            "Takhemaret",
            "Tiaret",
            "Tidda",
            "Tousnina",
            "Zmalet El Emir Abdelkade",
          ],
        },
        "15": {
          name: "Tizi Ouzou",
          communes: [
            "Abi Youcef",
            "Aghribs",
            "Agouni Gueghrane",
            "Ain El Hammam",
            "Ain Zaouia",
            "Ait Aggouacha",
            "Ait Bouaddou",
            "Ait Boumehdi",
            "Ait Chafaa",
            "Ait Khellili",
            "Ait Mahmoud",
            "Ait Oumalou",
            "Ait Toudert",
            "Ait Yahia",
            "Ait Yahia Moussa",
            "Akbil",
            "Akerrou",
            "Assi Youcef",
            "Azazga",
            "Azeffoun",
            "Beni Aissi",
            "Beni Douala",
            "Beni Yenni",
            "Beni Zikki",
            "Beni Zmenzer",
            "Boghni",
            "Boudjima",
            "Bounouh",
            "Bouzeguene",
            "Djebel Aissa Mimoun",
            "Draa Ben Khedda",
            "Draa El Mizan",
            "Freha",
            "Frikat",
            "Iboudrarene",
            "Idjeur",
            "Iferhounene",
            "Ifigha",
            "Iflissen",
            "Illilten",
            "Illoula Oumalou",
            "Imsouhal",
            "Irdjen",
            "Larba Nath Irathen",
            "Larbaa Nath Irathen",
            "M'kira",
            "Maatkas",
            "Makouda",
            "Mechtras",
            "Mekla",
            "Mizrana",
            "Ouacif",
            "Ouadhias",
            "Ouaguenoune",
            "Sidi Naamane",
            "Souamaa",
            "Souk El Thenine",
            "Tadmait",
            "Tigzirt",
            "Timizart",
            "Tirmitine",
            "Tizi Ghenif",
            "Tizi N'tleta",
            "Tizi Ouzou",
            "Tizi Rached",
            "Yakourene",
            "Yatafene",
            "Zekri",
          ],
        },
        "16": {
          name: "Alger",
          communes: [
            "Ain Benian",
            "Ain Taya",
            "Alger Centre",
            "Bab El Oued",
            "Bab Ezzouar",
            "Baba Hesen",
            "Bachedjerah",
            "Bains Romains",
            "Baraki",
            "Ben Aknoun",
            "Beni Messous",
            "Bir Mourad Rais",
            "Bir Touta",
            "Birkhadem",
            "Bologhine Ibnou Ziri",
            "Bordj El Bahri",
            "Bordj El Kiffan",
            "Bourouba",
            "Bouzareah",
            "Casbah",
            "Cheraga",
            "Dar El Beida",
            "Dely Ibrahim",
            "Djasr Kasentina",
            "Douira",
            "Draria",
            "El Achour",
            "El Biar",
            "El Harrach",
            "El Madania",
            "El Magharia",
            "El Merssa",
            "El Mouradia",
            "Herraoua",
            "Hussein Dey",
            "Hydra",
            "Kheraisia",
            "Kouba",
            "Les Eucalyptus",
            "Maalma",
            "Mohamed Belouzdad",
            "Mohammadia",
            "Oued Koriche",
            "Oued Smar",
            "Ouled Chebel",
            "Ouled Fayet",
            "Rahmania",
            "Rais Hamidou",
            "Reghaia",
            "Rouiba",
            "Sehaoula",
            "Setaouali",
            "Sidi M'hamed",
            "Sidi Moussa",
            "Souidania",
            "Tessala El Merdja",
            "Zeralda",
          ],
        },
        "17": {
          name: "Djelfa",
          communes: [
            "Ain Chouhada",
            "Ain El Ibel",
            "Ain Fekka",
            "Ain Maabed",
            "Ain Oussera",
            "Amourah",
            "Benhar",
            "Benyagoub",
            "Birine",
            "Bouira Lahdab",
            "Charef",
            "Dar Chioukh",
            "Deldoul",
            "Djelfa",
            "Douis",
            "El Guedid",
            "El Idrissia",
            "El Khemis",
            "Faidh El Botma",
            "Guernini",
            "Guettara",
            "Had Sahary",
            "Hassi Bahbah",
            "Hassi El Euch",
            "Hassi Fedoul",
            "M Liliha",
            "Messaad",
            "Moudjebara",
            "Oum Laadham",
            "Sed Rahal",
            "Selmana",
            "Sidi Baizid",
            "Sidi Ladjel",
            "Tadmit",
            "Zaafrane",
            "Zaccar",
          ],
        },
        "18": {
          name: "Jijel",
          communes: [
            "Bordj Tahar",
            "Boudria Beniyadjis",
            "Bouraoui Belhadef",
            "Boussif Ouled Askeur",
            "Chahna",
            "Chekfa",
            "Djemaa Beni Habibi",
            "Djimla",
            "El Ancer",
            "El Aouana",
            "El Kennar Nouchfi",
            "El Milia",
            "Emir Abdelkader",
            "Erraguene",
            "Ghebala",
            "Jijel",
            "Khiri Oued Adjoul",
            "Kouas",
            "Oudjana",
            "Ouled Rabah",
            "Ouled Yahia Khadrouch",
            "Selma Benziada",
            "Settara",
            "Sidi Abdelaziz",
            "Sidi Marouf",
            "Taher",
            "Texena",
            "Ziama Mansouria",
          ],
        },
        "19": {
          name: "Setif",
          communes: [
            "Ain Abessa",
            "Ain Arnat",
            "Ain Azel",
            "Ain El Kebira",
            "Ain Lahdjar",
            "Ain Legradj",
            "Ain Oulmane",
            "Ain Roua",
            "Ain Sebt",
            "Ait Naoual Mezada",
            "Ait Tizi",
            "Amoucha",
            "Babor",
            "Bazer Sakra",
            "Beidha Bordj",
            "Bellaa",
            "Beni Aziz",
            "Beni Chebana",
            "Beni Fouda",
            "Beni Mouhli",
            "Beni Ouartilane",
            "Beni Oussine",
            "Bir El Arch",
            "Bir Haddada",
            "Bouandas",
            "Bougaa",
            "Bousselam",
            "Boutaleb",
            "Dehamcha",
            "Djemila",
            "Draa Kebila",
            "El Eulma",
            "El Ouldja",
            "El Ouricia",
            "Guellal",
            "Guelta Zerka",
            "Guenzet",
            "Guidjel",
            "Hamam Soukhna",
            "Hamma",
            "Hammam Guergour",
            "Harbil",
            "Ksar El Abtal",
            "Maaouia",
            "Maouaklane",
            "Mezloug",
            "Oued El Barad",
            "Ouled Addouane",
            "Ouled Sabor",
            "Ouled Si Ahmed",
            "Ouled Tebben",
            "Rosfa",
            "Salah Bey",
            "Serdj El Ghoul",
            "Setif",
            "Tachouda",
            "Tala Ifacene",
            "Taya",
            "Tella",
            "Tizi N'bechar",
          ],
        },
        "20": {
          name: "Saida",
          communes: [
            "Ain El Hadjar",
            "Ain Sekhouna",
            "Ain Soltane",
            "Doui Thabet",
            "El Hassasna",
            "Hounet",
            "Maamora",
            "Moulay Larbi",
            "Ouled Brahim",
            "Ouled Khaled",
            "Saida",
            "Sidi Ahmed",
            "Sidi Amar",
            "Sidi Boubekeur",
            "Tircine",
            "Youb",
          ],
        },
        "21": {
          name: "Skikda",
          communes: [
            "Ain Bouziane",
            "Ain Charchar",
            "Ain Kechera",
            "Ain Zouit",
            "Azzaba",
            "Bekkouche Lakhdar",
            "Ben Azzouz",
            "Beni Bechir",
            "Beni Oulbane",
            "Beni Zid",
            "Bin El Ouiden",
            "Bouchetata",
            "Cheraia",
            "Collo",
            "Djendel Saadi Mohamed",
            "El Arrouch",
            "El Ghedir",
            "El Hadaiek",
            "El Marsa",
            "Emjez Edchich",
            "Es Sebt",
            "Filfila",
            "Hamadi Krouma",
            "Kanoua",
            "Kerkera",
            "Khenag Mayoum",
            "Oued Zhour",
            "Ouldja Boulbalout",
            "Ouled Attia",
            "Ouled Habbeba",
            "Oum Toub",
            "Ramdane Djamel",
            "Salah Bouchaour",
            "Sidi Mezghiche",
            "Skikda",
            "Tamalous",
            "Zerdezas",
            "Zitouna",
          ],
        },
        "22": {
          name: "Sidi Bel Abbes",
          communes: [
            "Ain Adden",
            "Ain El Berd",
            "Ain Kada",
            "Ain Thrid",
            "Ain Tindamine",
            "Amarnas",
            "Badredine El Mokrani",
            "Belarbi",
            "Ben Badis",
            "Benachiba Chelia",
            "Bir El Hammam",
            "Boudjebaa El Bordj",
            "Boukhanafis",
            "Chetouane Belaila",
            "Dhaya",
            "El Hacaiba",
            "Hassi Dahou",
            "Hassi Zahana",
            "Lamtar",
            "M'cid",
            "Makedra",
            "Marhoum",
            "Merine",
            "Mezaourou",
            "Mostefa Ben Brahim",
            "Moulay Slissen",
            "Oued Sebaa",
            "Oued Sefioun",
            "Oued Taourira",
            "Ras El Ma",
            "Redjem Demouche",
            "Sehala Thaoura",
            "Sfissef",
            "Sidi Ali Benyoub",
            "Sidi Ali Boussidi",
            "Sidi Bel Abbes",
            "Sidi Brahim",
            "Sidi Chaib",
            "Sidi Dahou Zairs",
            "Sidi Hamadouche",
            "Sidi Khaled",
            "Sidi Lahcene",
            "Sidi Yacoub",
            "Tabia",
            "Tafissour",
            "Taoudmout",
            "Teghalimet",
            "Telagh",
            "Tenira",
            "Tessala",
            "Tilmouni",
            "Zerouala",
          ],
        },
        "23": {
          name: "Annaba",
          communes: [
            "Ain Berda",
            "Annaba",
            "Berrahel",
            "Chetaibi",
            "Cheurfa",
            "El Bouni",
            "El Hadjar",
            "Eulma",
            "Oued El Aneb",
            "Seraidi",
            "Sidi Amar",
            "Treat",
          ],
        },
        "24": {
          name: "Guelma",
          communes: [
            "Ain Ben Beida",
            "Ain Hessania",
            "Ain Larbi",
            "Ain Makhlouf",
            "Ain Reggada",
            "Belkheir",
            "Ben Djarah",
            "Beni Mezline",
            "Bordj Sabat",
            "Bou Hachana",
            "Bou Hamdane",
            "Bouati Mahmoud",
            "Bouchegouf",
            "Bouhamra Ahmed",
            "Dahouara",
            "Djeballah Khemissi",
            "El Fedjoudj",
            "Guelaat Bou Sbaa",
            "Guelma",
            "Hamam Debagh",
            "Hammam N'bail",
            "Heliopolis",
            "Khezara",
            "Medjez Amar",
            "Medjez Sfa",
            "Nechmaya",
            "Oued Cheham",
            "Oued Fragha",
            "Oued Zenati",
            "Ras El Agba",
            "Roknia",
            "Sellaoua Announa",
            "Sidi Sandel",
            "Tamlouka",
          ],
        },
        "25": {
          name: "Constantine",
          communes: [
            "Ain Abid",
            "Ain Smara",
            "Ben Badis",
            "Beni Hamidene",
            "Constantine",
            "Didouche Mourad",
            "El Khroub",
            "Hamma Bouziane",
            "Ibn Ziad",
            "Messaoud Boujeriou",
            "Ouled Rahmouni",
            "Zighoud Youcef",
          ],
        },
        "26": {
          name: "Medea",
          communes: [
            "Ain Boucif",
            "Ain Ouksir",
            "Aissaouia",
            "Aziz",
            "Baata",
            "Ben Chicao",
            "Beni Slimane",
            "Berrouaghia",
            "Bir Ben Laabed",
            "Boghar",
            "Bouaiche",
            "Bouaichoune",
            "Bouchrahil",
            "Boughzoul",
            "Bouskene",
            "Chabounia",
            "Chelalet El Adhaoura",
            "Cheniguel",
            "Damiat",
            "Derrag",
            "Deux Bassins",
            "Djouab",
            "Draa Essamar",
            "El Azizia",
            "El Guelbelkebir",
            "El Hamdania",
            "El Omaria",
            "El Ouinet",
            "Hannacha",
            "Kef Lakhdar",
            "Khams Djouamaa",
            "Ksar El Boukhari",
            "Maghraoua",
            "Medea",
            "Medjebar",
            "Meftaha",
            "Mezerana",
            "Mihoub",
            "Ouamri",
            "Oued Harbil",
            "Ouled Antar",
            "Ouled Bouachra",
            "Ouled Brahim",
            "Ouled Deid",
            "Ouled Hellal",
            "Ouled Maaref",
            "Oum El Djellil",
            "Ouzera",
            "Rebaia",
            "Saneg",
            "Sedraya",
            "Seghouane",
            "Si Mahdjoub",
            "Sidi Demed",
            "Sidi Naamane",
            "Sidi Rabie",
            "Sidi Zahar",
            "Sidi Ziane",
            "Souagui",
            "Tablat",
            "Tafraout",
            "Tamesguida",
            "Tletat Ed Douair",
            "Zoubiria",
          ],
        },
        "27": {
          name: "Mostaganem",
          communes: [
            "Achaacha",
            "Ain Boudinar",
            "Ain Nouissy",
            "Ain Sidi Cherif",
            "Ain Tedles",
            "Benabdelmalek Ramdane",
            "Bouguirat",
            "Fornaka",
            "Hadjadj",
            "Hassi Mameche",
            "Hassiane",
            "Khadra",
            "Kheir Eddine",
            "Mansourah",
            "Mazagran",
            "Mesra",
            "Mostaganem",
            "Nekmaria",
            "Oued El Kheir",
            "Ouled Boughalem",
            "Ouled Maalah",
            "Safsaf",
            "Sayada",
            "Sidi Ali",
            "Sidi Belaattar",
            "Sidi Lakhdar",
            "Sirat",
            "Souaflia",
            "Sour",
            "Stidia",
            "Tazgait",
            "Touahria",
          ],
        },
        "28": {
          name: "M'Sila",
          communes: [
            "Ain El Hadjel",
            "Ain El Melh",
            "Ain Fares",
            "Ain Khadra",
            "Ain Rich",
            "Belaiba",
            "Ben Srour",
            "Beni Ilmane",
            "Benzouh",
            "Berhoum",
            "Bir Foda",
            "Bou Saada",
            "Bouti Sayeh",
            "Chellal",
            "Dehahna",
            "Djebel Messaad",
            "El Hamel",
            "El Houamed",
            "Hammam Dalaa",
            "Khettouti Sed El Jir",
            "Khoubana",
            "M'cif",
            "M'sila",
            "M'tarfa",
            "Maadid",
            "Maarif",
            "Magra",
            "Medjedel",
            "Menaa",
            "Mohamed Boudiaf",
            "Ouanougha",
            "Ouled Addi Guebala",
            "Ouled Derradj",
            "Ouled Madhi",
            "Ouled Mansour",
            "Ouled Sidi Brahim",
            "Ouled Slimane",
            "Oulteme",
            "Sidi Aissa",
            "Sidi Ameur",
            "Sidi Hadjeres",
            "Sidi M'hamed",
            "Slim",
            "Souamaa",
            "Tamsa",
            "Tarmount",
            "Zarzour",
          ],
        },
        "29": {
          name: "Mascara",
          communes: [
            "Ain Fares",
            "Ain Fekan",
            "Ain Ferah",
            "Ain Frass",
            "Alaimia",
            "Aouf",
            "Benian",
            "Bou Henni",
            "Bouhanifia",
            "Chorfa",
            "El Bordj",
            "El Gaada",
            "El Ghomri",
            "El Gueitena",
            "El Hachem",
            "El Keurt",
            "El Mamounia",
            "El Menaouer",
            "Ferraguig",
            "Froha",
            "Gharrous",
            "Ghriss",
            "Guerdjoum",
            "Hacine",
            "Khalouia",
            "Makhda",
            "Maoussa",
            "Mascara",
            "Matemore",
            "Mocta Douz",
            "Mohammadia",
            "Nesmot",
            "Oggaz",
            "Oued El Abtal",
            "Oued Taria",
            "Ras El Ain Amirouche",
            "Sedjerara",
            "Sehailia",
            "Sidi Abdeldjebar",
            "Sidi Abdelmoumene",
            "Sidi Boussaid",
            "Sidi Kada",
            "Sig",
            "Tighennif",
            "Tizi",
            "Zahana",
            "Zelamta",
          ],
        },
        "30": {
          name: "Ouargla",
          communes: [
            "Ain Beida",
            "El Borma",
            "Hassi Ben Abdellah",
            "Hassi Messaoud",
            "N'goussa",
            "Ouargla",
            "Rouissat",
            "Sidi Khouiled",
          ],
        },
        "31": {
          name: "Oran",
          communes: [
            "Ain Biya",
            "Ain Kerma",
            "Ain Turk",
            "Arzew",
            "Ben Freha",
            "Bethioua",
            "Bir El Djir",
            "Boufatis",
            "Bousfer",
            "Boutlelis",
            "El Ancar",
            "El Braya",
            "El Kerma",
            "Es Senia",
            "Gdyel",
            "Hassi Ben Okba",
            "Hassi Bounif",
            "Hassi Mefsoukh",
            "Marsat El Hadjadj",
            "Mers El Kebir",
            "Messerghin",
            "Oran",
            "Oued Tlelat",
            "Sidi Ben Yebka",
            "Sidi Chami",
            "Tafraoui",
          ],
        },
        "32": {
          name: "El Bayadh",
          communes: [
            "Ain El Orak",
            "Arbaouat",
            "Boualem",
            "Bougtoub",
            "Boussemghoun",
            "Brezina",
            "Cheguig",
            "Chellala",
            "El Bayadh",
            "El Biodh Sidi Cheikh",
            "El Bnoud",
            "El Kheither",
            "El Mehara",
            "Ghassoul",
            "Kef El Ahmar",
            "Krakda",
            "Rogassa",
            "Sidi Ameur",
            "Sidi Slimane",
            "Sidi Tifour",
            "Stitten",
            "Tousmouline",
          ],
        },
        "33": {
          name: "Illizi",
          communes: [
            "Bordj Omar Driss",
            "Debdeb",
            "Illizi",
            "In Amenas",
          ],
        },
        "34": {
          name: "Bordj Bou Arreridj",
          communes: [
            "Ain Taghrout",
            "Ain Tesra",
            "Belimour",
            "Ben Daoud",
            "Bir Kasdali",
            "Bordj Bou Arreridj",
            "Bordj Ghdir",
            "Bordj Zemora",
            "Colla",
            "Djaafra",
            "El Ach",
            "El Achir",
            "El Anseur",
            "El Hamadia",
            "El M'hir",
            "El Main",
            "Ghilassa",
            "Haraza",
            "Hasnaoua",
            "Khelil",
            "Ksour",
            "Mansoura",
            "Medjana",
            "Ouled Brahem",
            "Ouled Dahmane",
            "Ouled Sidi Brahim",
            "Rabta",
            "Ras El Oued",
            "Sidi Embarek",
            "Tafreg",
            "Taglait",
            "Teniet En Nasr",
            "Tesmart",
            "Tixter",
          ],
        },
        "35": {
          name: "Boumerdes",
          communes: [
            "Afir",
            "Ammal",
            "Baghlia",
            "Ben Choud",
            "Beni Amrane",
            "Bordj Menaiel",
            "Boudouaou",
            "Boudouaou El Bahri",
            "Boumerdes",
            "Bouzegza Keddara",
            "Chabet El Ameur",
            "Corso",
            "Dellys",
            "Djinet",
            "El Kharrouba",
            "Hammedi",
            "Isser",
            "Khemis El Khechna",
            "Larbatache",
            "Leghata",
            "Naciria",
            "Ouled Aissa",
            "Ouled Hedadj",
            "Ouled Moussa",
            "Si Mustapha",
            "Sidi Daoud",
            "Souk El Haad",
            "Taourga",
            "Thenia",
            "Tidjelabine",
            "Timezrit",
            "Zemmouri",
          ],
        },
        "36": {
          name: "El Tarf",
          communes: [
            "Ain El Assel",
            "Ain Kerma",
            "Asfour",
            "Ben M Hidi",
            "Berrihane",
            "Besbes",
            "Bougous",
            "Bouhadjar",
            "Bouteldja",
            "Chebaita Mokhtar",
            "Chefia",
            "Chihani",
            "Drean",
            "Echatt",
            "El Aioun",
            "El Kala",
            "El Tarf",
            "Hammam Beni Salah",
            "Lac Des Oiseaux",
            "Oued Zitoun",
            "Raml Souk",
            "Souarekh",
            "Zerizer",
            "Zitouna",
          ],
        },
        "37": {
          name: "Tindouf",
          communes: [
            "Oum El Assel",
            "Tindouf",
          ],
        },
        "38": {
          name: "Tissemsilt",
          communes: [
            "Ammari",
            "Beni Chaib",
            "Beni Lahcene",
            "Bordj Bounaama",
            "Bordj El Emir Abdelkader",
            "Bou Caid",
            "Khemisti",
            "Larbaa",
            "Lardjem",
            "Layoune",
            "Lazharia",
            "Maacem",
            "Melaab",
            "Ouled Bessem",
            "Sidi Abed",
            "Sidi Boutouchent",
            "Sidi Lantri",
            "Sidi Slimane",
            "Tamellalet",
            "Theniet El Had",
            "Tissemsilt",
            "Youssoufia",
          ],
        },
        "39": {
          name: "El Oued",
          communes: [
            "Bayadha",
            "Ben Guecha",
            "Debila",
            "Douar El Maa",
            "El Ogla",
            "El Oued",
            "Guemar",
            "Hamraia",
            "Hassani Abdelkrim",
            "Hassi Khalifa",
            "Kouinine",
            "Magrane",
            "Mih Ouansa",
            "Nakhla",
            "Oued El Alenda",
            "Ourmes",
            "Reguiba",
            "Robbah",
            "Sidi Aoun",
            "Taghzout",
            "Taleb Larbi",
            "Trifaoui",
          ],
        },
        "40": {
          name: "Khenchela",
          communes: [
            "Ain Touila",
            "Babar",
            "Baghai",
            "Bouhmama",
            "Chelia",
            "Cherchar",
            "Djellal",
            "El Hamma",
            "El Mahmal",
            "El Oueldja",
            "Ensigha",
            "Kais",
            "Khenchela",
            "Khirane",
            "M'sara",
            "M'toussa",
            "Ouled Rechache",
            "Remila",
            "Tamza",
            "Taouzianat",
            "Yabous",
          ],
        },
        "41": {
          name: "Souk Ahras",
          communes: [
            "Ain Soltane",
            "Ain Zana",
            "Bir Bouhouche",
            "Drea",
            "Haddada",
            "Hanencha",
            "Khedara",
            "Khemissa",
            "M'daourouche",
            "Machroha",
            "Merahna",
            "Oued Kebrit",
            "Ouled Driss",
            "Ouled Moumen",
            "Oum El Adhaim",
            "Quillen",
            "Ragouba",
            "Safel El Ouiden",
            "Sedrata",
            "Sidi Fredj",
            "Souk Ahras",
            "Taoura",
            "Terraguelt",
            "Tiffech",
            "Zaarouria",
            "Zouabi",
          ],
        },
        "42": {
          name: "Tipaza",
          communes: [
            "Aghbal",
            "Ahmer El Ain",
            "Ain Tagourait",
            "Attatba",
            "Beni Mileuk",
            "Bou Haroun",
            "Bou Ismail",
            "Bourkika",
            "Chaiba",
            "Cherchell",
            "Damous",
            "Douaouda",
            "Fouka",
            "Gouraya",
            "Hadjout",
            "Hadjret Ennous",
            "Khemisti",
            "Kolea",
            "Larhat",
            "Menaceur",
            "Merad",
            "Messelmoun",
            "Nador",
            "Sidi Amar",
            "Sidi Ghiles",
            "Sidi Rached",
            "Sidi Semiane",
            "Tipaza",
          ],
        },
        "43": {
          name: "Mila",
          communes: [
            "Ahmed Rachedi",
            "Ain Beida Harriche",
            "Ain Mellouk",
            "Ain Tine",
            "Amira Arres",
            "Benyahia Abderrahmane",
            "Bouhatem",
            "Chelghoum Laid",
            "Chigara",
            "Derrahi Bousselah",
            "El Mechira",
            "Elayadi Barbes",
            "Ferdjioua",
            "Grarem Gouga",
            "Hamala",
            "Mila",
            "Minar Zarza",
            "Oued Athmenia",
            "Oued Endja",
            "Oued Seguen",
            "Ouled Khalouf",
            "Rouached",
            "Sidi Khelifa",
            "Sidi Merouane",
            "Tadjenanet",
            "Tassadane Haddada",
            "Teleghma",
            "Terrai Bainem",
            "Tessala",
            "Tiberguent",
            "Yahia Beniguecha",
            "Zeghaia",
          ],
        },
        "44": {
          name: "Ain Defla",
          communes: [
            "Ain Benian",
            "Ain Bouyahia",
            "Ain Defla",
            "Ain Lechiakh",
            "Ain Soltane",
            "Ain Tork",
            "Arib",
            "Barbouche",
            "Bathia",
            "Belaas",
            "Ben Allal",
            "Bir Ould Khelifa",
            "Bordj Emir Khaled",
            "Boumedfaa",
            "Bourached",
            "Djelida",
            "Djemaa Ouled Cheikh",
            "Djendel",
            "El Abadia",
            "El Amra",
            "El Attaf",
            "El Maine",
            "Hammam Righa",
            "Hassania",
            "Hoceinia",
            "Khemis Miliana",
            "Mekhatria",
            "Miliana",
            "Oued Chorfa",
            "Oued Djemaa",
            "Rouina",
            "Sidi Lakhdar",
            "Tacheta Zegagha",
            "Tarik Ibn Ziad",
            "Tiberkanine",
            "Zeddine",
          ],
        },
        "45": {
          name: "Naama",
          communes: [
            "Ain Ben Khelil",
            "Ain Safra",
            "Assela",
            "Djeniane Bourzeg",
            "El Biod",
            "Kasdir",
            "Makman Ben Amer",
            "Mecheria",
            "Moghrar",
            "Naama",
            "Sfissifa",
            "Tiout",
          ],
        },
        "46": {
          name: "Ain Temouchent",
          communes: [
            "Aghlal",
            "Ain El Arbaa",
            "Ain Kihal",
            "Ain Temouchent",
            "Ain Tolba",
            "Aoubellil",
            "Beni Saf",
            "Bouzedjar",
            "Chaabat El Ham",
            "Chentouf",
            "El Amria",
            "El Malah",
            "El Messaid",
            "Emir Abdelkader",
            "Hammam Bouhadjar",
            "Hassasna",
            "Hassi El Ghella",
            "Oued Berkeche",
            "Oued Sebbah",
            "Ouled Boudjemaa",
            "Ouled Kihal",
            "Oulhaca El Gheraba",
            "Sidi Ben Adda",
            "Sidi Boumediene",
            "Sidi Ouriache",
            "Sidi Safi",
            "Tamzoura",
            "Terga",
          ],
        },
        "47": {
          name: "Ghardaia",
          communes: [
            "Berriane",
            "Bounoura",
            "Dhayet Bendhahoua",
            "El Atteuf",
            "El Guerrara",
            "Ghardaia",
            "Mansoura",
            "Metlili",
            "Sebseb",
            "Zelfana",
          ],
        },
        "48": {
          name: "Relizane",
          communes: [
            "Ain Rahma",
            "Ain Tarek",
            "Ammi Moussa",
            "Belaassel Bouzagza",
            "Bendaoud",
            "Beni Dergoun",
            "Beni Zentis",
            "Dar Ben Abdelah",
            "Djidiouia",
            "El Guettar",
            "El H'madna",
            "El Hassi",
            "El Matmar",
            "El Ouldja",
            "Had Echkalla",
            "Hamri",
            "Kalaa",
            "Lahlef",
            "Mazouna",
            "Mediouna",
            "Mendes",
            "Merdja Sidi Abed",
            "Ouarizane",
            "Oued El Djemaa",
            "Oued Essalem",
            "Oued Rhiou",
            "Ouled Aiche",
            "Ouled Sidi Mihoub",
            "Ramka",
            "Relizane",
            "Sidi Khettab",
            "Sidi Lazreg",
            "Sidi M'hamed Benali",
            "Sidi M'hamed Benaouda",
            "Sidi Saada",
            "Souk El Had",
            "Yellel",
            "Zemmoura",
          ],
        },
        "49": {
          name: "Timimoun",
          communes: [
            "Aougrout",
            "Charouine",
            "Deldoul",
            "Ksar Kaddour",
            "Metarfa",
            "Ouled Aissa",
            "Ouled Said",
            "Talmine",
            "Timimoun",
            "Tinerkouk",
          ],
        },
        "50": {
          name: "Bordj Badji Mokhtar",
          communes: [
            "Bordj Badji Mokhtar",
            "Timiaouine",
          ],
        },
        "51": {
          name: "Ouled Djellal",
          communes: [
            "Besbes",
            "Chaiba",
            "Doucen",
            "Ouled Djellal",
            "Ras El Miad",
            "Sidi Khaled",
          ],
        },
        "52": {
          name: "Beni Abbes",
          communes: [
            "Beni Abbes",
            "Beni Ikhlef",
            "El Ouata",
            "Igli",
            "Kerzaz",
            "Ksabi",
            "Ouled Khoudir",
            "Tabelbala",
            "Tamtert",
            "Timoudi",
          ],
        },
        "53": {
          name: "In Salah",
          communes: [
            "Foggaret Azzaouia",
            "In Ghar",
            "In Salah",
          ],
        },
        "54": {
          name: "In Guezzam",
          communes: [
            "Ain Guezzam",
            "Tin Zouatine",
          ],
        },
        "55": {
          name: "Touggourt",
          communes: [
            "Benaceur",
            "Blidet Amor",
            "El Alia",
            "El Hadjira",
            "Megarine",
            "Mnaguer",
            "Nezla",
            "Sidi Slimane",
            "Taibet",
            "Tebesbest",
            "Temacine",
            "Touggourt",
            "Zaouia El Abidia",
          ],
        },
        "56": {
          name: "Djanet",
          communes: [
            "Bordj El Haouass",
            "Djanet",
          ],
        },
        "57": {
          name: "El M'Ghair",
          communes: [
            "Djamaa",
            "El M'ghair",
            "Mrara",
            "Oum Touyour",
            "Sidi Amrane",
            "Sidi Khelil",
            "Still",
            "Tenedla",
          ],
        },
        "58": {
          name: "El Meniaa",
          communes: [
            "El Meniaa",
            "Hassi Fehal",
            "Hassi Gara",
          ],
        },
        "59": {
          name: "Aflou",
          communes: [
            "Aflou",
            "Ain Sidi Ali",
            "Brida",
            "El Beidha",
            "El Ghicha",
            "Gueltat Sidi Saad",
            "Hadj Mechri",
            "Oued Morra",
            "Oued M'zi",
            "Sebgag",
            "Sidi Bouzid",
            "Taouiala",
          ],
        },
        "60": {
          name: "El Abiodh Sidi Cheikh",
          communes: [
            "Arbaouat",
            "Boussemghoun",
            "Brezina",
            "Cheguig",
            "Chellala",
            "Ghassoul",
            "Labiodh Sidi Cheikh",
          ],
        },
        "61": {
          name: "El Aricha",
          communes: [
            "Bouihi",
            "El Aricha",
            "El Gor",
            "Sidi Djillali",
          ],
        },
        "62": {
          name: "El Kantara",
          communes: [
            "Ain Zaatout",
            "Branis",
            "Djemorah",
            "El Kantara",
            "El Outaya",
          ],
        },
        "63": {
          name: "Barika",
          communes: [
            "Azil Abedelkader",
            "Barika",
            "Bitam",
            "Djezzar",
            "M Doukal",
            "Ouled Ammar",
            "Seggana",
            "Tilatou",
          ],
        },
        "64": {
          name: "Bou Saada",
          communes: [
            "Ain El Melh",
            "Ain Fares",
            "Ain Rich",
            "Ben Srour",
            "Benzouh",
            "Bir Foda",
            "Bou Saada",
            "El Hamel",
            "Maadid",
            "Maarif",
            "Medjedel",
            "Menaa",
            "Mohamed Boudiaf",
            "M'tarfa",
            "Ouled Sidi Brahim",
            "Ouled Slimane",
            "Oulteme",
            "Sidi Ameur",
            "Sidi Hadjeres",
            "Sidi M'hamed",
            "Slim",
            "Tamsa",
            "Zarzour",
          ],
        },
        "65": {
          name: "Bir El Ater",
          communes: [
            "Bir-El-Ater",
            "El Ogla El Malha",
            "Ferkane",
            "Negrine",
          ],
        },
        "66": {
          name: "Ksar El Boukhari",
          communes: [
            "Ain Boucif",
            "Ain Ouksir",
            "Aziz",
            "Boghar",
            "Bouaiche",
            "Boughzoul",
            "Chabounia",
            "Chelalet El Adhaoura",
            "Cheniguel",
            "Derrag",
            "El Ouinet",
            "Kef Lakhdar",
            "Ksar El Boukhari",
            "M'fatha",
            "Ouled Antar",
            "Ouled Emaaraf",
            "Ouled Hellal",
            "Oum El Djellil",
            "Saneg",
            "Sidi Demed",
            "Tafraout",
          ],
        },
        "67": {
          name: "Ksar Chellala",
          communes: [
            "Bougara",
            "Hamadia",
            "Ksar Chellala",
            "Rechaiga",
            "Serghine",
            "Zmalet El Emir Abdelkade",
          ],
        },
        "68": {
          name: "Ain Oussara",
          communes: [
            "Ain Fekka",
            "Ain Oussera",
            "Benhar",
            "Birine",
            "Bouira Lahdab",
            "El Khemis",
            "Guernini",
            "Had Sahary",
            "Hassi Fedoul",
            "Sidi Laadjel",
          ],
        },
        "69": {
          name: "Messaad",
          communes: [
            "Amourah",
            "Deldoul",
            "Faidh El Botma",
            "Guettara",
            "Messaad",
            "Oum Laadham",
            "Sed Rahal",
            "Selmana",
          ],
        },
      };

      /* ══════════════════════════════════════════════════════
         CUSTOM DROPDOWN (Wilaya / Commune)
      ══════════════════════════════════════════════════════ */
      function toggleCustomSelect(name) {
        const trigger = document.getElementById(name + "Trigger");
        const list = document.getElementById(name + "Dropdown");
        if (trigger.getAttribute("aria-disabled") === "true") return;
        const isOpen = !dropdownState[name];
        closeAllDropdowns();
        if (isOpen) {
          dropdownState[name] = true;
          trigger.classList.add("open");
          trigger.setAttribute("aria-expanded", "true");
          list.classList.add("open");
          const searchInput = list.querySelector("input");
          if (searchInput) {
            searchInput.value = "";
            filterDropdown(name, "");
            setTimeout(() => searchInput.focus(), 50);
          }
        }
      }

      function closeAllDropdowns() {
        ["wilaya", "commune"].forEach((name) => {
          dropdownState[name] = false;
          const trigger = document.getElementById(name + "Trigger");
          const list = document.getElementById(name + "Dropdown");
          if (trigger) {
            trigger.classList.remove("open");
            trigger.setAttribute("aria-expanded", "false");
          }
          if (list) list.classList.remove("open");
        });
      }

      document.addEventListener("click", (e) => {
        if (!e.target.closest(".custom-select-wrap")) closeAllDropdowns();
        if (!e.target.closest("#desktopSearch")) {
          const dd = document.getElementById("searchDropdown");
          if (dd) dd.classList.remove("open");
        }
      });

      function handleDropdownKey(e, name) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggleCustomSelect(name);
        }
        if (e.key === "Escape") closeAllDropdowns();
      }

      function filterDropdown(name, query) {
        const optionsEl = document.getElementById(name + "Options");
        const allOpts = optionsEl.querySelectorAll(".dropdown-option");
        let visibleCount = 0;
        allOpts.forEach((opt) => {
          const match = opt.dataset.label
            .toLowerCase()
            .includes(query.toLowerCase());
          opt.style.display = match ? "" : "none";
          if (match) visibleCount++;
        });
        let emptyEl = optionsEl.querySelector(".dropdown-empty");
        if (!visibleCount) {
          if (!emptyEl) {
            emptyEl = document.createElement("div");
            emptyEl.className = "dropdown-empty";
            optionsEl.appendChild(emptyEl);
          }
          emptyEl.textContent = "No results found";
          emptyEl.style.display = "";
        } else if (emptyEl) emptyEl.style.display = "none";
      }

      function selectWilayaOption(code, label) {
        selectedWilayaCode = code;
        document.getElementById("wilayaLabel").textContent = label;
        const trigger = document.getElementById("wilayaTrigger");
        trigger.classList.remove("placeholder", "error-field");
        document.getElementById("wilayaErr").textContent = "";
        document
          .querySelectorAll("#wilayaOptions .dropdown-option")
          .forEach((o) => {
            const sel = o.dataset.value === code;
            o.classList.toggle("selected", sel);
            o.querySelector(".check-icon").style.display = sel
              ? "block"
              : "none";
          });
        closeAllDropdowns();
        populateCommune(code);
        updateDeliveryPriceDisplay();
        updateOrderSummary();
      }

      function updateDeliveryPriceDisplay() {
        const items = cartGet();
        const subtotal = items.reduce((s, i) => s + i.unitPrice * i.qty, 0);
        const { freeDelivery } = getPromoDiscount(items, 0);
        const isFreeDel = freeDelivery || subtotal >= 15000;

        const costs = getDeliveryCost();
        const homePriceEl = document.querySelector(
          "#deliveryHome .delivery-option-price",
        );
        const officePriceEl = document.querySelector(
          "#deliveryOffice .delivery-option-price",
        );
        if (homePriceEl)
          homePriceEl.textContent = selectedWilayaCode
            ? (isFreeDel ? "FREE 🎉 (0 DA)" : `+${costs.home.toLocaleString("fr-DZ")} DA`)
            : "—";
        if (officePriceEl)
          officePriceEl.textContent = selectedWilayaCode
            ? (isFreeDel ? "FREE 🎉 (0 DA)" : `+${costs.office.toLocaleString("fr-DZ")} DA`)
            : "—";
      }

      function selectCommuneOption(name) {
        selectedCommuneName = name;
        document.getElementById("communeLabel").textContent = name;
        const trigger = document.getElementById("communeTrigger");
        trigger.classList.remove("placeholder", "error-field");
        document.getElementById("communeErr").textContent = "";
        document
          .querySelectorAll("#communeOptions .dropdown-option")
          .forEach((o) => {
            const sel = o.dataset.value === name;
            o.classList.toggle("selected", sel);
            o.querySelector(".check-icon").style.display = sel
              ? "block"
              : "none";
          });
        closeAllDropdowns();
      }

      function populateWilayas() {
        const optionsEl = document.getElementById("wilayaOptions");
        if (!optionsEl) return;
        optionsEl.innerHTML = "";

        const hiddenSet = new Set();
        (_hiddenWilayas || []).forEach((w) => {
          if (w != null) {
            const str = String(w).trim().toLowerCase();
            hiddenSet.add(str);
            const m = str.match(/^(\d+)\s*-\s*(.+)$/);
            if (m) {
              hiddenSet.add(m[1]);
              hiddenSet.add(m[1].padStart(2, "0"));
              hiddenSet.add(m[2].trim());
            }
          }
        });

        (_deliveryPrices || []).forEach((dp) => {
          if (dp.is_hidden || dp.hidden) {
            if (dp.wilaya) {
              const wStr = String(dp.wilaya).trim().toLowerCase();
              hiddenSet.add(wStr);
              const m = wStr.match(/^(\d+)\s*-\s*(.+)$/);
              if (m) {
                hiddenSet.add(m[1]);
                hiddenSet.add(m[1].padStart(2, "0"));
                hiddenSet.add(m[2].trim());
              }
            }
            if (dp.id) hiddenSet.add(String(dp.id).trim().toLowerCase());
          }
        });

        Object.entries(WILAYAS)
          .sort((a, b) => parseInt(a[0]) - parseInt(b[0]))
          .forEach(([code, data]) => {
            const label = `${code} - ${data.name}`;
            const codeStr = String(code).trim().toLowerCase();
            const codePadded = codeStr.padStart(2, "0");
            const nameStr = (data.name || "").trim().toLowerCase();

            const isHidden =
              hiddenSet.has(codeStr) ||
              hiddenSet.has(codePadded) ||
              hiddenSet.has(nameStr) ||
              hiddenSet.has(`${codePadded} - ${nameStr}`) ||
              hiddenSet.has(label.toLowerCase());

            if (isHidden) return;

            const div = document.createElement("div");
            div.className = "dropdown-option";
            div.dataset.value = code;
            div.dataset.label = label;
            div.innerHTML = `<span>${label}</span><svg class="check-icon" style="display:none;flex-shrink:0;" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>`;
            div.onclick = () => selectWilayaOption(code, label);
            optionsEl.appendChild(div);
          });
      }

      function populateCommune(wilayaCode) {
        const trigger = document.getElementById("communeTrigger");
        const optionsEl = document.getElementById("communeOptions");
        optionsEl.innerHTML = "";
        selectedCommuneName = "";
        document.getElementById("communeLabel").textContent = "Select commune…";
        trigger.classList.add("placeholder");
        trigger.removeAttribute("aria-disabled");
        (WILAYAS[wilayaCode]?.communes || []).forEach((name) => {
          const div = document.createElement("div");
          div.className = "dropdown-option";
          div.dataset.value = name;
          div.dataset.label = name;
          div.innerHTML = `<span>${name}</span><svg class="check-icon" style="display:none;flex-shrink:0;" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>`;
          div.onclick = () => selectCommuneOption(name);
          optionsEl.appendChild(div);
        });
      }

      /* ══════════════════════════════════════════════════════
         FORM VALIDATION & SUBMIT
      ══════════════════════════════════════════════════════ */
      function validateField(id, errId, msg) {
        const el = document.getElementById(id);
        const err = document.getElementById(errId);
        const val = el ? el.value.trim() : "";
        if (!val) {
          if (el) el.classList.add("error");
          err.textContent = msg;
          return false;
        }
        if (el) el.classList.remove("error");
        err.textContent = "";
        return true;
      }

      function validateCustomField(value, errId, msg) {
        const err = document.getElementById(errId);
        const trigger = document.getElementById(
          errId.replace("Err", "Trigger"),
        );
        if (!value) {
          if (trigger) trigger.classList.add("error-field");
          err.textContent = msg;
          return false;
        }
        if (trigger) trigger.classList.remove("error-field");
        err.textContent = "";
        return true;
      }

      async function submitOrder() {
        // Bot checks
        if (document.getElementById("hp_website").value !== "") return;
        if (Date.now() - PAGE_LOAD_TIME < 4000) {
          showToast("Please review your order before submitting.");
          return;
        }

        let valid = true;
        valid =
          validateField(
            "fullName",
            "fullNameErr",
            "Full name is required",
          ) && valid;
        const fullNameEl = document.getElementById("fullName");
        if (fullNameEl.value.trim() && fullNameEl.value.trim().length < 3) {
          document.getElementById("fullNameErr").textContent =
            "Enter your full name (min 3 characters)";
          valid = false;
        }
        valid =
          validateField("phone", "phoneErr", "Phone number is required") &&
          valid;
        valid =
          validateCustomField(
            selectedWilayaCode,
            "wilayaErr",
            "Please select a wilaya",
          ) && valid;
        valid =
          validateCustomField(
            selectedCommuneName,
            "communeErr",
            "Please select a commune",
          ) && valid;

        const phoneEl = document.getElementById("phone");
        if (phoneEl.value && !/^(05|06|07)[0-9]{8}$/.test(phoneEl.value.trim().replace(/\s/g, ""))) {
          phoneEl.classList.add("error");
          document.getElementById("phoneErr").textContent =
            "Enter a valid Algerian phone number (05x, 06x or 07x)";
          valid = false;
        }

        const items = cartGet();
        if (!items.length) {
          showToast("Your cart is empty");
          return;
        }

        if (!valid) {
          showToast("Please fill all required fields");
          return;
        }

        // Re-validate applied promos before submitting
        const now = new Date();
        for (const pr of [...appliedPromos]) {
          const fresh = _allPromos.find(p => p.id === pr.id);
          if (!fresh || fresh.status !== "active") {
            showToast(`Promo code "${pr.code}" is no longer active and was removed.`);
            appliedPromos = appliedPromos.filter(p => p.id !== pr.id);
            renderPromoTagsCO(); updateOrderSummary(); return;
          }
          if (fresh.expiry) {
            const exp = new Date(fresh.expiry); exp.setHours(23, 59, 59, 999);
            if (exp < now) {
              showToast(`Promo code "${pr.code}" has expired and was removed.`);
              appliedPromos = appliedPromos.filter(p => p.id !== pr.id);
              renderPromoTagsCO(); updateOrderSummary(); return;
            }
          }
          if (fresh.maxUses && fresh.uses >= fresh.maxUses) {
            showToast(`Promo code "${pr.code}" has reached its limit and was removed.`);
            appliedPromos = appliedPromos.filter(p => p.id !== pr.id);
            renderPromoTagsCO(); updateOrderSummary(); return;
          }
        }

        const fullName = fullNameEl.value.trim();
        const phone = document.getElementById("phone").value.trim();
        const address = document.getElementById("address").value.trim();
        const wilayaData = WILAYAS[selectedWilayaCode];
        const wilayaName = wilayaData ? wilayaData.name : selectedWilayaCode;
        const deliveryCost = getDeliveryCost()[selectedDelivery];
        const subtotal = items.reduce((s, i) => s + i.unitPrice * i.qty, 0);
        const { discount, freeDelivery } = getPromoDiscount(
          items,
          deliveryCost,
        );
        const isFreeDel = freeDelivery || subtotal >= 15000;
        const finalDeliveryCost = isFreeDel ? 0 : deliveryCost;
        const total = subtotal + finalDeliveryCost - discount;

        const payload = {
          action: "submitCartOrder",
          fullName,
          phone,
          address,
          wilaya: `${selectedWilayaCode} - ${wilayaName}`,
          commune: selectedCommuneName,
          deliveryType: selectedDelivery,
          deliveryCost: finalDeliveryCost,
          promoCode: appliedPromos.map((pr) => pr.code).join(","),
          promoDiscount: discount,
          items: items.map((i) => ({
            productId: i.productId || i.id || "",
            name: i.name,
            isGift: !!i.isGift,
            flavor: i.flavor || "",
            variant: i.variant || "",
            qty: i.isGift ? 1 : i.qty,
            unitPrice: i.unitPrice,
            lineTotal: i.isGift ? 0 : i.unitPrice * i.qty,
          })),
          subtotal,
          total,
        };

        const receiptSnapshot = { ...payload, items: (payload.items || []).map(function (it) { return { ...it }; }) };

                const submitBtn = document.getElementById("submitOrderBtn");
        if (submitBtn) { submitBtn.disabled = true; submitBtn.style.opacity = "0.6"; }
        try {
          const res = await fetch("/api/submit-order", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
          const data = await res.json().catch(() => ({ success: true }));
          if (!data || data.success === false) {
            showToast((data && data.error) || "Order failed. Please try again.");
            if (submitBtn) { submitBtn.disabled = false; submitBtn.style.opacity = ""; }
            return;
          }
          const orderIdStr = data.id ? ` Your order ID is <strong>${escapeHtml(data.id)}</strong>.` : ` Your order of ${items.length} item${items.length !== 1 ? "s" : ""}.`;
document.getElementById("successMsg").innerHTML = `Thank you ${escapeHtml(fullName)}!${orderIdStr} Total: ${total.toLocaleString("fr-DZ")} DA. We'll call you shortly to confirm.`;
          document.getElementById("successOverlay").classList.add("show");
          if (data && data.id) {
            _receiptData = Object.assign({}, receiptSnapshot, { orderId: String(data.id) });
            const rBtn = document.getElementById("downloadReceiptBtn");
            if (rBtn) { rBtn.style.display = "inline-flex"; }
          }
        } catch (e) {
          document.getElementById("successMsg").innerHTML = `Thank you ${escapeHtml(fullName)}! Your order of ${items.length} item${items.length !== 1 ? "s" : ""}. Total: ${total.toLocaleString("fr-DZ")} DA. We'll call you shortly to confirm.`;
          document.getElementById("successOverlay").classList.add("show");
        } finally {
          if (submitBtn) { submitBtn.disabled = false; submitBtn.style.opacity = ""; }
        }
      }

      function closeSuccess() {
        localStorage.removeItem(CART_KEY);
        document.getElementById("successOverlay").classList.remove("show");
        window.location.href = "/supplements/products";
      }

      function escapeHtml(v) {
        return String(v == null ? "" : v)
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;")
          .replace(/'/g, "&#39;");
      }

      function escapeJsAttr(v) {
        return String(v == null ? "" : v)
          .replace(/\\/g, "\\\\")
          .replace(/'/g, "\\'")
          .replace(/\n/g, "\\n")
          .replace(/\r/g, "\\r")
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;");
      }

      function safeImageUrl(v) {
        const s = String(v == null ? "" : v).trim();
        if (/^https:\/\//i.test(s) || /^http:\/\//i.test(s) || s.indexOf("//") === 0 || s.indexOf("/") === 0) return s;
        return "";
      }

      function downloadReceipt() {
        if (!_receiptData) return;
        const r = _receiptData;
        const fmt = (n) => (Number(n) || 0).toLocaleString("fr-FR");
        const dateStr = new Date().toLocaleString("fr-DZ");
        const custName = r.fullName || [r.firstName, r.lastName].filter(Boolean).join(" ") || "—";
        const isHome = String(r.deliveryType || "home").toLowerCase() === "home";
        const deliveryLabel = isHome ? "🏠 Home Delivery" : "📦 Office Pickup";
        const wilayaCommune = r.wilaya + (r.commune ? " (" + r.commune + ")" : "");

        const itemsHtml = (r.items || [])
          .map(function (it) {
            const giftTag = it.isGift ? " 🎁" : "";
            const detail = [it.variant, it.flavor].filter(Boolean).join(" | ");
            return (
              "<tr style='border-bottom:1px dashed #e2e8f0;'>" +
              "<td style='padding:6px 0;'>" +
              "<div style='font-weight:700; color:#0f172a; font-size:12px;'><span dir='auto'>" + escapeHtml(it.name) + "</span>" + giftTag + "</div>" +
              (detail ? "<div style='font-size:10px; color:#64748b;' dir='auto'>" + escapeHtml(detail) + "</div>" : "") +
              "<div style='font-size:11px; color:#475569;'>" + (Number(it.qty) || 1) + " × " + fmt(it.unitPrice) + " DA</div>" +
              "</td>" +
              "<td style='text-align:right; font-weight:700; vertical-align:top; padding-top:6px;'>" + fmt(it.lineTotal) + " DA</td>" +
              "</tr>"
            );
          })
          .join("");

        const deliveryInfo =
          "<div style='font-size:10px; color:#64748b; margin:12px 0 8px; padding:8px 10px; border:1px dashed #e2e8f0; border-radius:6px;'>" +
          "<div><span style='opacity:.85;'>Wilaya/Commune:</span> <span dir='auto' style='color:#0f172a; font-weight:600;'>" + escapeHtml(wilayaCommune || "—") + "</span></div>" +
          (r.address
            ? "<div style='margin-top:3px;'><span style='opacity:.85;'>Address:</span> <span dir='auto' style='color:#0f172a; font-weight:600;'>" + escapeHtml(r.address) + "</span></div>"
            : "") +
          "<div style='margin-top:3px;'>" + deliveryLabel + "</div>" +
          "</div>";

        const totalsHtml =
          "<div class='totals'>" +
          "<div><span>Subtotal:</span><strong>" + fmt(r.subtotal) + " DA</strong></div>" +
          (Number(r.deliveryCost) > 0
            ? "<div><span>Delivery Fee:</span><strong>" + fmt(r.deliveryCost) + " DA</strong></div>"
            : "") +
          (Number(r.promoDiscount) > 0
            ? "<div><span>Discount (" + escapeHtml(r.promoCode || "PROMO") + "):</span><strong style='color:#b91c1c;'>-" + fmt(r.promoDiscount) + " DA</strong></div>"
            : "") +
          "<div class='grand-total'><span>TOTAL:</span><span>" + fmt(r.total) + " DA</span></div>" +
          "</div>";

        const htmlContent =
          "<!DOCTYPE html><html><head><title>Ticket - " + escapeHtml(r.orderId || "") + "</title>" +
          "<style>" +
          "@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&display=swap');" +
          "body { font-family:'Inter',sans-serif; padding:20px; margin:0; background:#fff; font-size:12px; color:#0f172a; }" +
          ".receipt { max-width:320px; margin:0 auto; border:1px solid #e2e8f0; padding:16px; border-radius:12px; }" +
          ".header { text-align:center; border-bottom:1.5px dashed #cbd5e1; padding-bottom:12px; margin-bottom:12px; }" +
          ".brand { font-size:18px; font-weight:900; color:#b91c1c; }" +
          ".info { font-size:10px; color:#64748b; margin-top:2px; }" +
          "table { width:100%; border-collapse:collapse; margin-bottom:12px; }" +
          ".totals { border-top:1.5px dashed #cbd5e1; padding-top:8px; font-size:11px; }" +
          ".totals div { display:flex; justify-content:space-between; margin-bottom:4px; }" +
          ".grand-total { font-size:15px; font-weight:900; color:#b91c1c; border-top:1px solid #0f172a; padding-top:6px; margin-top:4px; }" +
          ".footer { text-align:center; font-size:10px; color:#94a3b8; margin-top:16px; border-top:1px dashed #cbd5e1; padding-top:10px; }" +
          ".btn-print { width:100%; padding:10px; background:#0f172a; color:#fff; border:none; border-radius:8px; font-weight:700; margin-bottom:12px; cursor:pointer; }" +
          "@media print { .no-print { display:none !important; } }" +
          "</style></head><body>" +
          "<div class='no-print'><button class='btn-print' onclick='window.print()'>🖨️ Print / Save PDF</button></div>" +
          "<div class='receipt'>" +
          "<div class='header'>" +
          "<div class='brand'>BYBENS Supplements</div>" +
          "<div class='info'>Sports Nutrition &amp; Supplements</div>" +
          "<div class='info' style='margin-top:4px;'>Ticket: #" + escapeHtml(r.orderId || "—") + "</div>" +
          "<div class='info'>Date: " + escapeHtml(dateStr) + "</div>" +
          "<div class='info'>Customer: <span dir='auto'>" + escapeHtml(custName) + "</span> (<span dir='auto'>" + escapeHtml(r.phone || "—") + "</span>)</div>" +
          "</div>" +
          deliveryInfo +
          "<table><tbody>" + itemsHtml + "</tbody></table>" +
          totalsHtml +
          "<div class='footer'>Thank you for shopping with ByBens!<br>www.bybens.com</div>" +
          "</div>" +
          "</body></html>";

        const printWindow = window.open("", "_blank", "width=400,height=600");
        if (!printWindow) {
          showToast("Please allow popups to print your receipt.");
          return;
        }
        printWindow.document.open();
        printWindow.document.write(htmlContent);
        printWindow.document.close();
        printWindow.focus();
      }

      /* ══════════════════════════════════════════════════════
         SEARCH
      ══════════════════════════════════════════════════════ */
      function parseField(val) {
        if (!val) return [];
        if (Array.isArray(val)) return val;
        const s = String(val).trim();
        if (s === "" || s === "[]") return [];
        if (s.startsWith("[")) {
          try {
            return JSON.parse(s);
          } catch (e) {}
        }
        return s
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean);
      }

      function getProductPrice(p, variantIndex) {
        const idx = variantIndex != null ? variantIndex : 0;
        const variants = parseField(p.variants);
        const base = (variants.length > idx && Number(variants[idx].price)) ? Number(variants[idx].price) : (Number(p.price) || 0);
        const disc = Number(p.discount) || 0;
        if (disc <= 0) return base;
        if (disc <= 100) return Math.max(0, Math.round(base * (1 - disc / 100)));
        return Math.max(0, Math.round(base - disc));
      }

      function handleSearch(query) {
        const dropdown = document.getElementById("searchDropdown");
        const mobileResults = document.getElementById("mobileSearchResults");
        const q = (query || "").trim().toLowerCase();
        const tpl = `<p style="font-size:13px;color:var(--gray-400);text-align:center;margin-top:40px;">Start typing to search products…</p>`;
        if (!q) {
          dropdown.classList.remove("open");
          dropdown.innerHTML = "";
          if (mobileResults) mobileResults.innerHTML = tpl;
          return;
        }
        const matches = _allProducts
          .filter(
            (p) =>
              p.name.toLowerCase().includes(q) ||
              (p.brand || "").toLowerCase().includes(q) ||
              parseField(p.flavors).some((f) =>
                (typeof f === "object" ? f.name || "" : String(f))
                  .toLowerCase()
                  .includes(q),
              ),
          );
        const rows = matches
          .map((p) => {
            const price = getProductPrice(p, 0).toLocaleString("fr-DZ");
            const _t0 = Array.isArray(p.imageUrl) ? p.imageUrl[0] : p.imageUrl;
            const thumb = _t0
              ? `<img src="${safeImageUrl(_t0)}" alt="${escapeHtml(p.name)}" />`
              : `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--gray-300)" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 21V9"/></svg>`;
            return `
            <div class="search-drop-item" onclick="window.location.href='/supplements/product-detail?id=${escapeJsAttr(encodeURIComponent(p.id))}'">
              <div class="search-drop-thumb">${thumb}</div>
              <div class="search-drop-info">
                <p class="search-drop-brand">${escapeHtml(p.brand || "")}</p>
                <p class="search-drop-name">${escapeHtml(p.name)}</p>
              </div>
              <span class="search-drop-price">${price} DA</span>
            </div>`;
          })
          .join("");
        if (!matches.length) {
          const empty = `<div class="search-drop-empty">No results for "${escapeHtml(query)}"</div>`;
          dropdown.innerHTML = empty;
          dropdown.classList.add("open");
          if (mobileResults) mobileResults.innerHTML = empty;
          return;
        }
        dropdown.innerHTML = rows;
        dropdown.classList.add("open");
        if (mobileResults) mobileResults.innerHTML = rows;
      }

      document.addEventListener("DOMContentLoaded", () => {
        const si = document.getElementById("searchInput");
        if (si) {
          si.addEventListener("keydown", (e) => {
            if (e.key === "Escape") {
              const dd = document.getElementById("searchDropdown");
              if (dd) dd.classList.remove("open");
            }
            if (e.key === "Enter") {
              const q = e.target.value.trim();
              if (q)
                window.location.href = `/supplements/products?q=${encodeURIComponent(q)}`;
            }
          });
        }
      });

      function openMobileSearch() {
        document.getElementById("mobileSearchOverlay").style.display = "flex";
        document.body.style.overflow = "hidden";
        setTimeout(
          () => document.getElementById("mobileSearchInput").focus(),
          50,
        );
      }
      function closeMobileSearch() {
        document.getElementById("mobileSearchOverlay").style.display = "none";
        document.body.style.overflow = "";
      }

      /* ══════════════════════════════════════════════════════
         MOBILE MENU
      ══════════════════════════════════════════════════════ */
      function toggleMobileMenu() {
        const btn = document.getElementById("hamburgerBtn");
        const menu = document.getElementById("mobileMenu");
        const overlay = document.getElementById("mobileOverlay");
        const isOpen = menu.classList.toggle("open");
        if (overlay) overlay.classList.toggle("open", isOpen);
        btn.classList.toggle("open", isOpen);
        btn.setAttribute("aria-expanded", isOpen);
        document.body.style.overflow = isOpen ? "hidden" : "";
      }

      function toggleMobileCat(btn) {
        const item = btn.closest(".m-cat-item");
        const isOpen = item.classList.contains("open");
        document
          .querySelectorAll(".m-cat-item.open")
          .forEach((el) => el.classList.remove("open"));
        if (!isOpen) item.classList.add("open");
      }

      /* ══════════════════════════════════════════════════════
         TOAST
      ══════════════════════════════════════════════════════ */
      let toastTimer;
      function showToast(msg) {
        const toast = document.getElementById("toast");
        document.getElementById("toastMsg").textContent = msg;
        toast.classList.add("show");
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove("show"), 3000);
      }

      /* ══════════════════════════════════════════════════════
         I18N
      ══════════════════════════════════════════════════════ */
      const i18n = {
        en: {
          "nav.home": "Home",
          "nav.products": "Products",
          "nav.contact": "Contact",
          "form.fullName": "Full Name",
          "form.phone": "Phone Number",
          "form.wilaya": "Wilaya",
          "form.address": "Address (Optional)",
          "form.commune": "Commune",
          "form.deliveryType": "Delivery Type",
          "form.homeDelivery": "🏠 Home Delivery",
          "form.officePick": "📦 Office Pickup",
          "form.deliveredDoor": "Delivered to your door",
          "form.pickupOffice": "Pickup at nearest office",
          "form.selectWilaya": "Select wilaya…",
          "form.selectWilayaFirst": "Select wilaya first",
          "form.orderSummary": "Order Summary",
          "form.delivery": "Delivery",
          "form.total": "Total",
          "form.confirmOrder": "CONFIRM ORDER",
          "form.deliveryDetails": "Delivery Details",
          "checkout.title": "Checkout",
          "checkout.yourOrder": "Your Order",
          "checkout.empty": "Your cart is empty",
          "checkout.goShop": "Continue Shopping",
          "checkout.subtotal": "Subtotal",
          "breadcrumb.home": "Home",
          "breadcrumb.cart": "Cart",
          "breadcrumb.checkout": "Checkout",
          "detail.bulkLabel": "Wholesale Pricing",
          "detail.bulkNotice": "Ordering 5 or more? Contact us on WhatsApp for a special wholesale discount!",
          "section.alsoLike": "You May Also Like",
          "footer.tagline":
            "Algeria's premier sports nutrition store. Authentic products, fast delivery, and expert support to fuel your performance.",
          "footer.shop": "Shop",
          "footer.allProducts": "All Products",
          "footer.protein": "Protein",
          "footer.preworkout": "Pre-Workout",
          "footer.creatine": "Creatine",
          "footer.vitamins": "Vitamins",
          "footer.info": "Information",
          "footer.shipping": "Shipping Policy",
          "footer.returns": "Returns",
          "footer.faq": "FAQ",
          "footer.contact": "Contact Us",
          "footer.location": "Algiers, Algeria",
          "footer.rights": "All rights reserved.",
          "search.cancel": "Cancel",
          "success.title": "Order Placed!",
          "success.back": "Back to Products",
        },
        fr: {
          "nav.home": "Accueil",
          "nav.products": "Produits",
          "nav.contact": "Contact",
          "form.fullName": "Nom complet",
          "form.phone": "Numéro de téléphone",
          "form.wilaya": "Wilaya",
          "form.address": "Adresse (Facultatif)",
          "form.commune": "Commune",
          "form.deliveryType": "Type de livraison",
          "form.homeDelivery": "🏠 Livraison à domicile",
          "form.officePick": "📦 Retrait en bureau",
          "form.deliveredDoor": "Livré chez vous",
          "form.pickupOffice": "Retrait au bureau le plus proche",
          "form.selectWilaya": "Choisir la wilaya…",
          "form.selectWilayaFirst": "Choisir une wilaya d'abord",
          "form.orderSummary": "Récapitulatif",
          "form.delivery": "Livraison",
          "form.total": "Total",
          "form.confirmOrder": "CONFIRMER LA COMMANDE",
          "form.deliveryDetails": "Détails de livraison",
          "checkout.title": "Passer la commande",
          "checkout.yourOrder": "Votre Commande",
          "checkout.empty": "Votre panier est vide",
          "checkout.goShop": "Continuer vos achats",
          "checkout.subtotal": "Sous-total",
          "breadcrumb.home": "Accueil",
          "breadcrumb.cart": "Panier",
          "breadcrumb.checkout": "Commande",
          "detail.bulkLabel": "Prix de Gros",
          "detail.bulkNotice": "Vous en commandez 5 ou plus ? Contactez-nous sur WhatsApp pour une remise spéciale !",
          "section.alsoLike": "Vous Aimerez Aussi",
          "footer.brand.desc":
            "La première destination algérienne pour la nutrition sportive authentique.",
          "footer.links": "Liens Rapides",
          "footer.shipping": "Politique de livraison",
          "footer.returns": "Retours",
          "footer.categories": "Catégories",
          "footer.contact": "Envoyer un Message",
          "form.name": "Votre Nom",
          "form.email": "Email / Téléphone",
          "form.message": "Message",
          "form.send": "Envoyer",
          "shipping.title": "Politique de livraison",
          "shipping.item1.title": "Livraison Nationale",
          "shipping.item1.text": "Nous livrons dans les 58 wilayas d'Algérie via Imir Logistics. Une nutrition sportive de qualité livrée à votre porte.",
          "shipping.item2.title": "Livraison Gratuite",
          "shipping.item2.text": "Les commandes de plus de 15 000 DA bénéficient de la livraison gratuite ! Pour les autres, des tarifs standards s'appliquent.",
          "shipping.item3.title": "Délais Standards",
          "shipping.item3.text": "Les commandes sont traitées sous 24h. La livraison prend généralement 2-3 jours ouvrables pour les grandes villes.",
          "returns.title": "Retours & Remboursements",
          "returns.item1.title": "Politique de Retour",
          "returns.item1.text": "Vous avez 1 jour pour retourner un produit. Les articles doivent être non ouverts, dans leur emballage d'origine.",
          "returns.item2.title": "Processus Facile",
          "returns.item2.text": "Contactez-nous via WhatsApp or Instagram pour initier un retour. Nous vous guiderons étape par étape.",
          "returns.item3.title": "Mode de Remboursement",
          "returns.item3.text": "Une fois l'article inspecté, nous proposons des échanges ou un avoir. Les remboursements en espèces sont soumis à évaluation.",
          "toast.sent": "Message envoyé!",
          "footer.shop": "Boutique",
          "footer.allProducts": "Tous les Produits",
          "footer.protein": "Protéine",
          "footer.preworkout": "Pré-Entraînement",
          "footer.creatine": "Créatine",
          "footer.vitamins": "Vitamines",
          "footer.info": "Informations",
          "footer.shipping": "Politique de livraison",
          "footer.returns": "Retours",
          "footer.faq": "FAQ",
          "footer.contact": "Contactez-nous",
          "footer.location": "Alger, Algérie",
          "footer.rights": "Tous droits réservés.",
          "search.cancel": "Annuler",
          "success.title": "Commande Passée !",
          "success.back": "Retour aux Produits",
        },
        ar: {
          "nav.home": "الرئيسية",
          "nav.products": "المنتجات",
          "nav.contact": "اتصل بنا",
          "form.fullName": "الاسم الكامل",
          "form.phone": "رقم الهاتف",
          "form.wilaya": "الولاية",
          "form.address": "العنوان (اختياري)",
          "form.commune": "البلدية",
          "form.deliveryType": "نوع التوصيل",
          "form.homeDelivery": "🏠 توصيل للمنزل",
          "form.officePick": "📦 استلام من المكتب",
          "form.deliveredDoor": "يُسلَّم إلى بابك",
          "form.pickupOffice": "الاستلام من أقرب مكتب",
          "form.selectWilaya": "اختر الولاية…",
          "form.selectWilayaFirst": "اختر الولاية أولاً",
          "form.orderSummary": "ملخص الطلب",
          "form.delivery": "التوصيل",
          "form.total": "المجموع",
          "form.confirmOrder": "تأكيد الطلب",
          "form.deliveryDetails": "تفاصيل التوصيل",
          "checkout.title": "إتمام الشراء",
          "checkout.yourOrder": "طلبك",
          "checkout.empty": "سلتك فارغة",
          "checkout.goShop": "متابعة التسوق",
          "checkout.subtotal": "المجموع الفرعي",
          "breadcrumb.home": "الرئيسية",
          "breadcrumb.cart": "السلة",
          "breadcrumb.checkout": "الدفع",
          "detail.bulkLabel": "سعر الجملة",
          "detail.bulkNotice": "هل تطلب 5 قطع أو أكثر؟ اتصل بنا عبر واتساب للحصول على خصم خاص للجملة!",
          "section.alsoLike": "قد يعجبك أيضاً",
          "footer.brand.desc":
            "وجهتك الأولى في الجزائر للمكملات الرياضية الأصيلة.",
          "footer.links": "روابط سريعة",
          "footer.shipping": "سياسة الشحن",
          "footer.returns": "الإرجاع",
          "footer.categories": "الفئات",
          "footer.contact": "أرسل رسالة",
          "form.name": "اسمك",
          "form.email": "البريد / الهاتف",
          "form.message": "رسالتك",
          "form.send": "إرسال",
          "shipping.title": "سياسة الشحن",
          "shipping.item1.title": "توصيل وطني",
          "shipping.item1.text": "نوصّل إلى جميع الولايات الـ 58 في الجزائر عبر إيمير للوجستيك. مكملات رياضية عالية الجودة تصل إلى باب منزلك.",
          "shipping.item2.title": "توصيل مجاني",
          "shipping.item2.text": "الطلبات التي تتجاوز 15,000 دج تستفيد من توصيل مجاني! للطلبات الأخرى، تطبق أسعار الشحن القياسية.",
          "shipping.item3.title": "التوقيت القياسي",
          "shipping.item3.text": "يتم معالجة الطلبات خلال 24 ساعة. يستغرق التوصيل عادةً من يومين إلى 3 أيام عمل للمدن الكبرى.",
          "returns.title": "الإرجاع والاسترداد",
          "returns.item1.title": "سياسة الإرجاع",
          "returns.item1.text": "لديك 1 أيام لإرجاع المنتج. يجب أن تكون المنتجات غير مفتوحة وفي غلافها الأصلي مع الختم الأصلي.",
          "returns.item2.title": "عملية سهلة",
          "returns.item2.text": "اتصل بنا عبر واتساب أو إنستغرام لبدء عملية الإرجاع. سنوجهك خلال خطوات الاستبدال أو الاسترداد.",
          "returns.item3.title": "طريقة الاسترداد",
          "returns.item3.text": "بمجرد فحص المنتج المرتجع، نقدم خيارات الاستبدال بمنتجات أخرى أو رصيد متجر. المبالغ النقدية تخضع للتقييم.",
          "toast.sent": "تم إرسال رسالتك!",
          "footer.shop": "المتجر",
          "footer.allProducts": "جميع المنتجات",
          "footer.protein": "البروتين",
          "footer.preworkout": "ما قبل التمرين",
          "footer.creatine": "الكرياتين",
          "footer.vitamins": "الفيتامينات",
          "footer.info": "معلومات",
          "footer.shipping": "سياسة الشحن",
          "footer.returns": "الإرجاع",
          "footer.faq": "الأسئلة الشائعة",
          "footer.contact": "اتصل بنا",
          "footer.location": "الجزائر العاصمة، الجزائر",
          "footer.rights": "جميع الحقوق محفوظة.",
          "search.cancel": "إلغاء",
          "success.title": "تم تقديم الطلب!",
          "success.back": "العودة إلى المنتجات",
        },
      };

      let currentLang = "en";

      function switchLang(lang) {
        localStorage.setItem("bybens_lang", lang);
        currentLang = lang;
        const t = i18n[lang];
        const isAr = lang === "ar";
        document.documentElement.lang = lang;
        document.documentElement.dir = isAr ? "rtl" : "ltr";
        document.querySelectorAll("[data-i18n]").forEach((el) => {
          const key = el.getAttribute("data-i18n");
          if (t[key] !== undefined) {
            if (el.tagName === "INPUT" || el.tagName === "TEXTAREA") {
              el.placeholder = t[key];
            } else el.textContent = t[key];
          }
        });
        document.querySelectorAll(".lang-btn").forEach((btn) => {
          btn.classList.toggle("active", btn.dataset.lang === lang);
        });
        const wt = document.getElementById("wilayaTrigger");
        if (wt && wt.classList.contains("placeholder"))
          document.getElementById("wilayaLabel").textContent =
            t["form.selectWilaya"] || "Select wilaya…";
        const ct = document.getElementById("communeTrigger");
        if (ct && ct.classList.contains("placeholder")) {
          const dis = ct.getAttribute("aria-disabled") === "true";
          document.getElementById("communeLabel").textContent = dis
            ? t["form.selectWilayaFirst"] || "Select wilaya first"
            : t["form.selectWilaya"] || "Select commune…";
        }
        // Re-render checkout items to update translated empty state if needed
        renderCheckoutItems();
      }

      /* ══════════════════════════════════════════════════════
         SCROLL
      ══════════════════════════════════════════════════════ */
      window.addEventListener(
        "scroll",
        () => {
          document
            .getElementById("site-header")
            .classList.toggle("scrolled", window.scrollY > 12);
          document
            .getElementById("scrollTop")
            .classList.toggle("visible", window.scrollY > 400);
        },
        { passive: true },
      );

      /* ══════════════════════════════════════════════════════
         INIT
      ══════════════════════════════════════════════════════ */
      document.addEventListener("DOMContentLoaded", () => {
        cartUpdateBadge();
        renderCheckoutItems();
        loadData();
        updateBulkNoticeVisibility(); // Initial check for bulk notice

        const savedLang = localStorage.getItem("bybens_lang") || "en";
        // Merge content.js into i18n
        if (window.BYBENS_CONTENT) {
          ["en", "fr", "ar"].forEach(function(lang) {
            if (window.BYBENS_CONTENT[lang]) Object.assign(i18n[lang], window.BYBENS_CONTENT[lang]);
          });
        }
        if (savedLang !== "en") switchLang(savedLang);
      });
