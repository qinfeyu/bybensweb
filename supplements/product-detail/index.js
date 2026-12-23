      /* ══════════════════════════════════════════════════════
         CONFIG
      ══════════════════════════════════════════════════════ */
      const SUPABASE_URL = window.SUPABASE_URL || "https://uogwlzuiemxwsnpigydg.supabase.co";
      const SUPABASE_ANON_KEY = window.SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVvZ3dsenVpZW14d3NucGlneWRnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODMyNTA3MDMsImV4cCI6MjA5ODgyNjcwM30.3IrYmHPKPUwki-hmkysLw3EAEcr_h8wLHZmRphDiOpI";
      const PAGE_LOAD_TIME = Date.now(); // used for bot timing check
      // getInitialData is provided by supabase-client.js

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

      let _allCategories = [];
      let _allSubCategories = [];
      let _allProducts = [];
      let _deliveryPrices = [];
      let _hiddenWilayas = [];
      let _bundleId = null;
      let _topSoldIds = [];
      let selectedProduct = null;

      function computeTopSoldIds(orders, prods) {
        const qty = {};
        orders.forEach((o) =>
          (o.items || []).forEach((it) => {
            const name = (it.name || "").split(" (")[0].trim().toLowerCase();
            if (name) qty[name] = (qty[name] || 0) + (Number(it.qty) || 1);
          }),
        );
        const top3 = Object.entries(qty)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([n]) => n);
        const ids = [];
        top3.forEach((name) => {
          const p = prods.find((x) => x.name.toLowerCase().trim() === name);
          if (p && !ids.includes(p.id)) ids.push(p.id);
        });
        return ids;
      }

      function computeBadge(p, bundleId, topSoldIds) {
        if (Number(p.stock) <= 0) return { type: "oos", label: "OUT OF STOCK" };
        if (topSoldIds && topSoldIds.includes(p.id))
          return { type: "hot", label: "HOT" };
        if (bundleId && p.id === bundleId)
          return { type: "bundle", label: "BUNDLE" };
        if (p.createdAt) {
          const c = new Date(p.createdAt),
            n = new Date();
          if (c.toDateString() === n.toDateString())
            return { type: "new", label: "NEW" };
        }
        const disc = p.discount || 0;
        if (disc > 0) return { type: "promo", label: "PROMO" };
        return null;
      }
      let selectedVariantIndex = 0;
      let selectedFlavor = "";
      let _productFlavorObjs = [];
      let selectedDelivery = "home";
      let selectedQty = 1;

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
      let _allPromos = [];
      let appliedPromos = []; // all validated promo objects (stacked)

      /* ── HELPERS ── */
      /**
       * Safely parse a value that might be:
       *   - already an Array
       *   - a JSON string like '[{"weight":"1kg","price":3500}]'
       *   - a comma-separated plain string (old format)
       *   - empty / null
       */
      function parseField(val) {
        if (!val) return [];
        if (Array.isArray(val)) return val;
        const s = String(val).trim();
        if (s === "" || s === "[]") return [];
        // Try JSON first
        if (s.startsWith("[")) {
          try {
            return JSON.parse(s);
          } catch (e) {}
        }
        // Fallback: treat as comma-separated plain strings
        return s
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean);
      }

      // Safely parse a JSON object field (dict) — may arrive as string or already parsed
      function parseObjectField(val) {
        if (!val) return {};
        if (typeof val === "object" && !Array.isArray(val)) return val;
        try {
          const parsed = JSON.parse(String(val));
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
        } catch (e) {}
        return {};
      }

      function getProductPrice(p, variantIndex) {
        const idx = variantIndex != null ? variantIndex : 0;
        const variants = parseField(p.variants);
        const base =
          variants.length > idx ? Number(variants[idx].price) || 0 : 0;
        const disc = Number(p.discount) || 0;
        if (disc <= 0) return base;
        if (disc <= 100) return Math.max(0, Math.round(base * (1 - disc / 100)));
        return Math.max(0, Math.round(base - disc));
      }

      /* ── CATEGORY NAV — FIX: always wrap in .cat-item div ── */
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
            // With dropdown — wrapped in .cat-item for hover to work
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
            // No sub-categories — still wrap in .cat-item for consistent hover underline
            dHTML += `<div class="cat-item"><a href="/supplements/products" class="cat-link">${escapeHtml(cat.name)}</a></div>`;
            mHTML += `<a href="/supplements/products" class="mobile-nav-link">${escapeHtml(cat.name)}</a>`;
          }
        });

        inner.innerHTML = dHTML;
        mobile.innerHTML = mHTML;
      }

      /* ── LOAD PRODUCT DATA ── */
      async function loadProductData() {
        try {
          const params = new URLSearchParams(window.location.search);
          const productId = params.get("id");

          const res = await getInitialData();
          if (!res || !res.success) throw new Error("getInitialData failed");

          _allCategories = res.categories || [];
          _allSubCategories = res.subCategories || [];
          _deliveryPrices = res.deliveryPrices || [];
          _allPromos = res.promos || [];
          _hiddenWilayas = [];
          if (res.settings) {
            let val = null;
            if (Array.isArray(res.settings)) {
              const hRow = res.settings.find((s) => s && s.key === "hidden_wilayas");
              if (hRow) val = hRow.value;
            } else if (typeof res.settings === "object") {
              val = res.settings.hidden_wilayas;
            }
            if (val) {
              try { _hiddenWilayas = typeof val === "string" ? JSON.parse(val) : val; } catch(e) {}
            }
          }
          populateWilayas();
          const bundle = res.bundle || {};
          if (bundle.bundleId) _bundleId = bundle.bundleId;

          renderCatNav(_allCategories, _allSubCategories);

          if (res.products && res.products.length) {
            const products = res.products;
            _allProducts = products;
            if (Array.isArray(res.orders))
              _topSoldIds = computeTopSoldIds(res.orders, products);
            const p =
              (productId ? products.find((x) => x.id === productId) : null) ||
              products[0];
            if (p) {
              selectedProduct = p;
              renderProduct();
              updateSummary();

              // Fetch heavy text fields (description, benefits, nutritional_facts) asynchronously in background
              (async () => {
                try {
                  let key = SUPABASE_ANON_KEY;
                  try {
                    const cfg = await fetch("/api/config").then((r) => r.json());
                    if (cfg && cfg.supabaseKey) key = cfg.supabaseKey;
                  } catch (e) {}

                  const detailRes = await fetch(
                    `${SUPABASE_URL}/rest/v1/products?select=description,benefits,nutritional_facts,stock,variants,flavors,status&id=eq.${p.id}`,
                    {
                      headers: { apikey: key, Authorization: "Bearer " + key },
                      cache: "no-store",
                    },
                  );
                  if (detailRes.ok) {
                    const detail = await detailRes.json();
                    if (detail && detail[0]) {
                      if (detail[0].description) p.description = detail[0].description;
                      if (detail[0].benefits) p.benefits = detail[0].benefits;
                      if (detail[0].nutritional_facts) p.nutritionalFacts = detail[0].nutritional_facts;
                      if (detail[0].stock !== undefined && detail[0].stock !== null) p.stock = detail[0].stock;
                      if (detail[0].variants && (Array.isArray(detail[0].variants) ? detail[0].variants.length > 0 : Boolean(detail[0].variants))) {
                        p.variants = detail[0].variants;
                      }
                      if (detail[0].flavors) p.flavors = detail[0].flavors;
                      if (detail[0].status) p.status = detail[0].status;
                      renderProduct();
                      updateSummary();
                    }
                  }
                } catch (e) {}
              })();

              // ── Footer categories (max 6) ──
              const footerList = document.getElementById("footerCategoryList");
              if (footerList) {
                footerList.innerHTML = _allCategories
                  .slice(0, 6)
                  .map((cat) => `<li><a href="/supplements/products?cat=${encodeURIComponent(cat.id)}">${escapeHtml(cat.name)}</a></li>`)
                  .join("");
              }
            }
            renderAlsoLike();
          }
        } catch (err) {
          console.error("Failed to load product data:", err);
          hideLoader();
          var section = document.querySelector(".product-detail-section");
          if (section) {
            section.innerHTML = [
              '<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;',
              'min-height:40vh;gap:16px;padding:40px 20px;text-align:center;">',
              '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#ad0000" stroke-width="1.5">',
              '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/>',
              '<line x1="12" y1="16" x2="12.01" y2="16"/></svg>',
              '<p style="font-family:var(--font-body);font-size:1rem;color:var(--gray-600);margin:0;">',
              'Unable to load product. Please check your connection and try again.</p>',
              '<button onclick="location.reload()" style="margin-top:8px;padding:12px 28px;',
              'background:var(--red);color:#fff;border:none;border-radius:8px;',
              'font-family:var(--font-body);font-size:0.95rem;font-weight:600;cursor:pointer;">',
              'Try Again</button></div>'
            ].join('');
          }
          return;
        }
        hideLoader();
      }

      function renderAlsoLike() {
        const grid = document.getElementById("alsoLikeGrid");
        if (!grid || !_allProducts.length) return;
        const others = _allProducts.filter(
          (p) =>
            p.status !== "inactive" &&
            (!selectedProduct || p.id !== selectedProduct.id),
        );
        // shuffle and take 4
        const picked = others
          .map((p) => ({ p, sort: Math.random() }))
          .sort((a, b) => a.sort - b.sort)
          .slice(0, 4)
          .map((x) => x.p);

        grid.innerHTML = picked
          .map((p) => {
            const price =
              p.variants && p.variants.length
                ? typeof p.variants[0] === "object"
                  ? p.variants[0].price
                  : 0
                : 0;
            const _alsoImgs = Array.isArray(p.imageUrl)
              ? p.imageUrl
              : p.imageUrl
                ? [p.imageUrl]
                : [];
            const img = _alsoImgs[0]
              ? `<img src="${safeImageUrl(_alsoImgs[0])}" alt="${escapeHtml(p.name)}" class="img-primary" loading="lazy" decoding="async" />${_alsoImgs[1] ? `<img src="${safeImageUrl(_alsoImgs[1])}" alt="${escapeHtml(p.name)}" class="img-hover" loading="lazy" decoding="async" />` : ""}`
              : `<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="var(--gray-200)" stroke-width="1"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 21V9"/></svg>`;
            const badge = computeBadge(p, _bundleId, _topSoldIds);
            return `
            <div class="also-card" onclick="window.location.href='/supplements/product-detail?id=${escapeJsAttr(encodeURIComponent(p.id))}'" style="cursor:pointer">
              <div class="also-card-img">${img}${badge ? `<span class="product-badge badge-${badge.type}">${badge.label}</span>` : ""}</div>
              <div class="also-card-body">
                <div class="also-card-name">${escapeHtml(p.name)}</div>
                <div class="also-card-price">${price ? price.toLocaleString("fr-DZ") + " DA" : ""}</div>
                <div class="also-card-actions">
                  ${
                    Number(p.stock) <= 0
                      ? `<button class="also-btn-cart" disabled style="opacity:0.45;cursor:not-allowed">Out of Stock</button>`
                      : `<button class="also-btn-cart" onclick="event.stopPropagation();openAddToCartModal('${escapeJsAttr(encodeURIComponent(p.id))}')">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
                    Add to Cart
                  </button>`
                  }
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

      /* ── RENDER PRODUCT ──
         FIX: Normalise variants/flavors with parseField() BEFORE reading them,
         then set selectedVariantIndex=0 and selectedFlavor before updateSummary()
      ── */
      function switchProductImg(url, thumbEl) {
        document.getElementById("productMainImg").src = safeImageUrl(url);
        document
          .querySelectorAll(".gallery-thumb")
          .forEach((t) => t.classList.remove("active"));
        thumbEl.classList.add("active");
      }

      function renderProduct() {
        const p = selectedProduct;

        // Normalise all array/object fields
        p.variants = parseField(p.variants);
        p.flavors = parseField(p.flavors);
        p.categoryIds = parseField(p.categoryIds);
        p.subCategoryIds = parseField(p.subCategoryIds);
        p.flavorImages = parseObjectField(p.flavorImages);

        document.title = `${p.name} – ByBens`;
        document.getElementById("breadcrumbName").textContent = p.name;
        document.getElementById("productBrand").textContent = p.brand || "";
        document.getElementById("productName").textContent = p.name;
        
        const sbbNameEl = document.getElementById("sbbName");
        if (sbbNameEl) sbbNameEl.textContent = p.name;

        // Image
        const imgWrap = document.getElementById("productImgWrap");
        imgWrap.onclick = openImagePopup;
        const thumbsEl = document.getElementById("galleryThumbs");
        const _imgs = Array.isArray(p.imageUrl)
          ? p.imageUrl
          : p.imageUrl
            ? [p.imageUrl]
            : [];
        imgWrap.querySelector(".placeholder-img-wrap")?.remove();
        imgWrap.querySelectorAll("img").forEach((el) => el.remove());
        if (_imgs.length > 0) {
          const ogImg = document.querySelector('meta[property="og:image"]');
          if (ogImg) ogImg.setAttribute("content", safeImageUrl(_imgs[0]));
          const twitterImg = document.querySelector('meta[name="twitter:image"]');
          if (twitterImg) twitterImg.setAttribute("content", safeImageUrl(_imgs[0]));
          const mainImg = document.createElement("img");
          mainImg.src = safeImageUrl(_imgs[0]);
          mainImg.alt = p.name;
          mainImg.id = "productMainImg";
          mainImg.style.cssText = "width:100%;height:100%;object-fit:cover;";
          imgWrap.appendChild(mainImg);
          if (_imgs.length > 1) {
            thumbsEl.innerHTML = _imgs
              .map(
                (url, i) =>
                  `<div class="gallery-thumb${i === 0 ? " active" : ""}" onclick="switchProductImg('${escapeJsAttr(safeImageUrl(url))}',this)"><img src="${safeImageUrl(url)}" alt="" /></div>`,
              )
              .join("");
            thumbsEl.style.display = "flex";
          } else {
            thumbsEl.style.display = "none";
          }
        }

        // Category tags
        const catEl = document.getElementById("productCategories");
        const tags = [];
        if (p.categoryIds.length) {
          p.categoryIds.forEach((cid) => {
            const cat = _allCategories.find((c) => c.id === cid);
            if (cat)
              tags.push(`<span class="cat-tag primary">${escapeHtml(cat.name)}</span>`);
          });
        }
        if (p.subCategoryIds.length) {
          p.subCategoryIds.forEach((sid) => {
            const sub = _allSubCategories.find((s) => s.id === sid);
            if (sub) tags.push(`<span class="cat-tag">${escapeHtml(sub.name)}</span>`);
          });
        }
        catEl.innerHTML = tags.join("");
        catEl.style.display = tags.length ? "flex" : "none";

        // Description
        document.getElementById("productDescription").innerHTML =
          sanitizeRichText(p.description) ||
          `${escapeHtml(p.name)} by ${escapeHtml(p.brand)} — a premium sports nutrition product.`;

        // Nutritional Facts (optional)
        const nutBox = document.getElementById("productNutritionalFactsBox");
        const nutEl = document.getElementById("productNutritionalFacts");
        if (p.nutritionalFacts && p.nutritionalFacts.trim()) {
          nutEl.innerHTML = sanitizeRichText(p.nutritionalFacts);
          nutBox.style.display = "";
        } else {
          nutBox.style.display = "none";
        }

        // Benefits (optional)
        const benBox = document.getElementById("productBenefitsBox");
        const benEl = document.getElementById("productBenefits");
        if (p.benefits && p.benefits.trim()) {
          benEl.innerHTML = sanitizeRichText(p.benefits);
          benBox.style.display = "";
        } else {
          benBox.style.display = "none";
        }

        // ── VARIANTS (weight/size) pills ──
        const weightGroup = document.getElementById("weightGroup");
        const weightPills = document.getElementById("weightPills");
        selectedVariantIndex = 0;

        // Normalise flavors globally (used by renderFlavorPills)
        _productFlavorObjs = (p.flavors || [])
          .map((f) =>
            typeof f === "object" && f !== null
              ? { name: f.name || f.label || "", qty: f.qty || 0 }
              : { name: String(f), qty: 0 },
          )
          .filter((fo) => fo.name);

        if (p.variants && p.variants.length > 0) {
          weightGroup.style.display = "";
          const hasNewStock = p.variants.some(
            (v) => typeof v === "object" && v.stock !== undefined,
          );
          weightPills.innerHTML = p.variants
            .map((v, i) => {
              let label;
              if (typeof v === "object" && v !== null) {
                label = v.weight
                  ? `${v.weight}${v.unit || ""}`
                  : v.label || v.name || `Option ${i + 1}`;
              } else {
                label = String(v);
              }
              const oos =
                hasNewStock &&
                typeof v === "object" &&
                v.stock !== undefined &&
                v.stock <= 0;
              return `<div class="variant-pill${i === 0 && !oos ? " active" : ""}${oos ? " variant-pill-oos" : ""}" ${oos ? "" : `onclick="selectVariant(this,${i})"`}>${escapeHtml(label)}</div>`;
            })
            .join("");
          // If first variant is OOS, auto-select first available
          if (p.variants[0] && p.variants[0].stock <= 0 && hasNewStock) {
            const firstAvailIdx = p.variants.findIndex(
              (v) => typeof v === "object" && v.stock > 0,
            );
            if (firstAvailIdx > 0) {
              selectedVariantIndex = firstAvailIdx;
              weightPills
                .querySelectorAll(".variant-pill")
                [firstAvailIdx]?.classList.add("active");
            }
          }
        } else {
          weightGroup.style.display = "none";
        }

        // ── FLAVORS ──
        renderFlavorPills();

        // ── PRICE ──
        updatePriceDisplay();

        // ── BADGE ──
        const badgeEl = document.getElementById("productBadge");
        const discount = Number(p.discount) || 0;
        const outOfStock = Number(p.stock) <= 0;
        let badge = null;
        if (outOfStock) badge = "oos";
        else if (discount > 0) badge = "sale";
        else if (
          p.createdAt &&
          Date.now() - new Date(p.createdAt).getTime() < 30 * 24 * 3600 * 1000
        )
          badge = "new";
        else if (Number(p.stock) <= 5) badge = "hot";

        if (badge) {
          badgeEl.textContent =
            badge === "oos" ? "OUT OF STOCK" : badge.toUpperCase();
          badgeEl.className = `product-badge badge-${badge}`;
          badgeEl.style.display = "";
        } else {
          badgeEl.style.display = "none";
        }

        // ── OUT OF STOCK: disable order buttons ──
        const btnCart = document.querySelector(".btn-add-to-cart-detail");
        const btnOrder = document.querySelector(".btn-order");
        let oosNotice = document.getElementById("oosNotice");
        if (outOfStock) {
          if (btnCart) btnCart.disabled = true;
          if (btnOrder) btnOrder.disabled = true;
          if (!oosNotice) {
            oosNotice = document.createElement("div");
            oosNotice.id = "oosNotice";
            oosNotice.className = "oos-notice";
            oosNotice.textContent = "This product is currently out of stock";
            btnCart && btnCart.parentNode.insertBefore(oosNotice, btnCart);
          }
          oosNotice.style.display = "";
        } else {
          if (btnCart) btnCart.disabled = false;
          if (btnOrder) btnOrder.disabled = false;
          if (oosNotice) oosNotice.style.display = "none";
        }

        // ── PROMO CODE field: show only if allowPromo is truthy ──
        const allowPromo =
          p.allowPromo === true ||
          String(p.allowPromo).toUpperCase() === "TRUE";
        document.getElementById("promoSection").style.display = allowPromo
          ? ""
          : "none";

        syncVariantImage();
      }

      /* ── Update just the price display (not summary) ── */
      function updatePriceDisplay() {
        const p = selectedProduct;
        const variants = parseField(p.variants);
        const v = variants[selectedVariantIndex];
        const basePrice = (v && Number(v.price)) ? Number(v.price) : (Number(p.price) || 0);
        const discount = Number(p.discount) || 0;
        let currentPrice = basePrice;
        let saveText = "";

        if (discount > 0) {
          if (discount <= 100) {
            currentPrice = Math.max(0, Math.round(basePrice * (1 - discount / 100)));
            saveText = `-${discount}%`;
          } else {
            currentPrice = Math.max(0, Math.round(basePrice - discount));
            saveText = `-${discount.toLocaleString("fr-DZ")} DA`;
          }
        }

        document.getElementById("productPrice").textContent =
          currentPrice.toLocaleString("fr-DZ") + " DA";

        const sbbPriceEl = document.getElementById("sbbPrice");
        if (sbbPriceEl) sbbPriceEl.textContent = currentPrice.toLocaleString("fr-DZ") + " DA";

        const oldPriceEl = document.getElementById("productOldPrice");
        const saveEl = document.getElementById("productSave");
        if (discount > 0 && basePrice > currentPrice) {
          oldPriceEl.textContent = basePrice.toLocaleString("fr-DZ") + " DA";
          oldPriceEl.style.display = "";
          saveEl.textContent = saveText;
          saveEl.style.display = "";
        } else {
          oldPriceEl.style.display = "none";
          saveEl.style.display = "none";
        }
      }

      /* ── Stock helpers ── */
      function getCurrentStock() {
        const p = selectedProduct;
        if (!p) return 0;
        const variants = parseField(p.variants);
        const v = variants[selectedVariantIndex];
        if (v && typeof v === "object") {
          // New system: variant has flavorStock per flavor
          if (v.flavorStock && selectedFlavor) {
            return Number(v.flavorStock[selectedFlavor]) || 0;
          }
          // New system: variant has stock (no flavors)
          if (v.stock !== undefined && !selectedFlavor) {
            return Number(v.stock) || 0;
          }
        }
        // Old system: flavor.qty or global stock
        if (selectedFlavor && _productFlavorObjs.length > 0) {
          const fo = _productFlavorObjs.find((f) => f.name === selectedFlavor);
          if (fo && fo.qty > 0) return fo.qty;
        }
        return Number(p.stock) || 0;
      }

      function renderFlavorPills() {
        const p = selectedProduct;
        const flavorGroup = document.getElementById("flavorGroup");
        const flavorPills = document.getElementById("flavorPills");

        if (!_productFlavorObjs.length) {
          flavorGroup.style.display = "none";
          selectedFlavor = "";
          document.getElementById("productFlavor").textContent = "";
          return;
        }

        flavorGroup.style.display = "";
        const variants = parseField(p.variants);
        const v = variants[selectedVariantIndex];
        const hasFlavorStock =
          v && typeof v === "object" && v.flavorStock !== undefined;
        const hasOldQty =
          !hasFlavorStock && _productFlavorObjs.some((fo) => fo.qty > 0);

        const isOOS = (fo) => {
          if (hasFlavorStock)
            return (
              v.flavorStock[fo.name] !== undefined &&
              v.flavorStock[fo.name] <= 0
            );
          if (hasOldQty) return fo.qty <= 0;
          return false;
        };

        // Pick first available flavor
        const firstAvail =
          _productFlavorObjs.find((fo) => !isOOS(fo)) || _productFlavorObjs[0];
        if (!selectedFlavor || isOOS({ name: selectedFlavor })) {
          selectedFlavor = firstAvail.name;
          document.getElementById("productFlavor").textContent =
            firstAvail.name;
        }

        flavorPills.innerHTML = _productFlavorObjs
          .map((fo) => {
            const oos = isOOS(fo);
            const active = fo.name === selectedFlavor;
            return `<div class="variant-pill${active ? " active" : ""}${oos ? " variant-pill-oos" : ""}" ${oos ? "" : `onclick="selectFlavor(this,'${escapeJsAttr(fo.name)}')"`}>${escapeHtml(fo.name)}</div>`;
          })
          .join("");
      }

      function syncVariantImage() {
        const p = selectedProduct;
        if (!p) return;
        const imgs = Array.isArray(p.imageUrl) ? p.imageUrl : (p.imageUrl ? [p.imageUrl] : []);
        let targetUrl = null; // Direct URL override (from flavorImages map)
        let targetImgIdx = 0; // Default to first image
        let found = false;

        // 1. Check p.flavorImages dict (URL-keyed by flavor name) — set by admin panel
        // parseObjectField already called in renderProduct, so this is always a plain object
        if (selectedFlavor && p.flavorImages && typeof p.flavorImages === "object") {
          // Try exact match first, then case-insensitive
          const directUrl = p.flavorImages[selectedFlavor]
            || p.flavorImages[Object.keys(p.flavorImages).find(k => k.trim().toLowerCase() === selectedFlavor.trim().toLowerCase())];
          if (directUrl) {
            targetUrl = directUrl;
            found = true;
          }
        }

        // 2. Fallback: check flavor object for .image (URL) or .imageIndex
        if (!found && selectedFlavor && Array.isArray(p.flavors)) {
          const fObj = p.flavors.find(f => {
            const name = typeof f === "object" ? f.name : f;
            return String(name).trim().toLowerCase() === selectedFlavor.trim().toLowerCase();
          });
          if (fObj && typeof fObj === "object") {
            // New format: .image is a direct URL
            if (fObj.image) {
              targetUrl = fObj.image;
              found = true;
            }
            // Legacy format: .imageIndex is an index into imgs[]
            else if (fObj.imageIndex !== undefined && fObj.imageIndex !== null && fObj.imageIndex !== "") {
              const parsedIdx = parseInt(fObj.imageIndex);
              if (!isNaN(parsedIdx) && imgs[parsedIdx]) {
                targetImgIdx = parsedIdx;
                found = true;
              }
            }
          }
        }

        // 3. Fallback to variant imageIndex
        if (!found && Array.isArray(p.variants) && p.variants[selectedVariantIndex]) {
          const v = p.variants[selectedVariantIndex];
          if (v && v.imageIndex !== undefined && v.imageIndex !== null && v.imageIndex !== "") {
            const parsedIdx = parseInt(v.imageIndex);
            if (!isNaN(parsedIdx) && imgs[parsedIdx]) {
              targetImgIdx = parsedIdx;
            }
          }
        }

        // Apply: if we have a direct URL use it, otherwise use index
        const finalUrl = safeImageUrl(targetUrl || imgs[targetImgIdx]);
        if (finalUrl) {
          const thumbs = document.querySelectorAll(".gallery-thumb");

          // Resolve both to absolute URLs for safe comparison
          const resolveUrl = (u) => { try { return new URL(u, location.href).href; } catch(e) { return u; } };
          const finalResolved = resolveUrl(finalUrl);

          // 1. Try matching by src (normalised)
          const matchingThumb = Array.from(thumbs).find(t => {
            const inner = t.querySelector("img");
            if (!inner) return false;
            return resolveUrl(inner.src) === finalResolved || resolveUrl(inner.getAttribute("src") || "") === finalResolved;
          });

          if (matchingThumb) {
            switchProductImg(finalUrl, matchingThumb);
          } else {
            // 2. No gallery thumb match — find which index in imgs array this url corresponds to
            const imgIdx = imgs.findIndex(u => resolveUrl(u) === finalResolved);
            if (imgIdx >= 0 && thumbs[imgIdx]) {
              switchProductImg(finalUrl, thumbs[imgIdx]);
            } else {
              // 3. Swap main image directly (flavor image not in gallery)
              const mainImg = document.getElementById("productMainImg");
              if (mainImg) mainImg.src = finalUrl;
            }
          }
        }
      }

      function selectVariant(el, idx) {
        selectedVariantIndex = idx;
        document
          .querySelectorAll("#weightPills .variant-pill")
          .forEach((p) => p.classList.remove("active"));
        el.classList.add("active");
        renderFlavorPills(); // re-evaluate OOS flavors for this variant
        syncVariantImage();
        // Clamp quantity to new variant stock
        const max = Math.min(5, getCurrentStock());
        let adjusted = false;
        if (selectedQty > max) {
          selectedQty = Math.max(1, max);
          adjusted = true;
        }
        const valEl = document.getElementById("qtyValue");
        valEl.textContent = selectedQty;
        if (adjusted) {
          valEl.classList.remove("qty-adjusted");
          void valEl.offsetWidth; // trigger reflow
          valEl.classList.add("qty-adjusted");
        }

        updatePriceDisplay();
        updateSummary();
      }

      let currentPopupImgIdx = 0;
      function openImagePopup() {
        const p = selectedProduct;
        if (!p) return;
        const mainImg = document.getElementById("productMainImg");
        if (!mainImg) return;
        
        const imgs = Array.isArray(p.imageUrl) ? p.imageUrl : (p.imageUrl ? [p.imageUrl] : []);
        // Identify index of current main image
        currentPopupImgIdx = imgs.indexOf(mainImg.getAttribute('src'));
        if (currentPopupImgIdx === -1) {
          currentPopupImgIdx = imgs.findIndex(url => mainImg.src.endsWith(url));
          if (currentPopupImgIdx === -1) currentPopupImgIdx = 0;
        }

        const overlay = document.getElementById("imgPopupOverlay");
        const content = document.getElementById("imgPopupContent");
        content.src = safeImageUrl(imgs[currentPopupImgIdx]);
        overlay.classList.add("open");
        document.body.style.overflow = "hidden";
        updatePopupNav();
      }

      function navigatePopupImage(delta, e) {
        if (e) e.stopPropagation();
        const p = selectedProduct;
        const imgs = Array.isArray(p.imageUrl) ? p.imageUrl : (p.imageUrl ? [p.imageUrl] : []);
        currentPopupImgIdx = (currentPopupImgIdx + delta + imgs.length) % imgs.length;
        document.getElementById("imgPopupContent").src = safeImageUrl(imgs[currentPopupImgIdx]);
      }

      function updatePopupNav() {
        const p = selectedProduct;
        const imgs = Array.isArray(p.imageUrl) ? p.imageUrl : (p.imageUrl ? [p.imageUrl] : []);
        const show = imgs.length > 1;
        document.getElementById("popupPrev").style.display = show ? "flex" : "none";
        document.getElementById("popupNext").style.display = show ? "flex" : "none";
      }

      function closeImagePopup() {
        document.getElementById("imgPopupOverlay").classList.remove("open");
        document.body.style.overflow = "";
      }

      function selectFlavor(el, f) {
        selectedFlavor = f;
        document
          .querySelectorAll("#flavorPills .variant-pill")
          .forEach((p) => p.classList.remove("active"));
        el.classList.add("active");
        document.getElementById("productFlavor").textContent = f;
        selectedQty = 1;
        document.getElementById("qtyValue").textContent = 1;
        // Clamp quantity to new flavor stock
        const stock = getCurrentStock();
        const max = Math.min(5, stock);
        let adjusted = false;
        if (selectedQty > max) {
          selectedQty = Math.max(1, max);
          adjusted = true;
        }
        const valEl = document.getElementById("qtyValue");
        valEl.textContent = selectedQty;
        if (adjusted) {
          valEl.classList.remove("qty-adjusted");
          void valEl.offsetWidth; // trigger reflow
          valEl.classList.add("qty-adjusted");
        }

        // Update bulk notice based on the new selectedQty
        const notice = document.getElementById("bulkNotice");
        if (notice) notice.style.display = "none";

        updateSummary();
        syncVariantImage();
      }

      function changeQty(delta) {
        const maxQty = Math.min(5, getCurrentStock() || 5);
        selectedQty = Math.min(maxQty, Math.max(1, selectedQty + delta));
        document.getElementById("qtyValue").textContent = selectedQty;

        // Show/hide bulk notice when qty reaches 3
        const notice = document.getElementById("bulkNotice");
        if (notice) notice.style.display = selectedQty >= 5 ? "flex" : "none";

        revalidateAppliedPromos();
        updateSummary();
      }

      function revalidateAppliedPromos() {
        if (!appliedPromos.length) return;
        const p = selectedProduct;
        if (!p) return;
        const variantPrice = getProductPrice(p, selectedVariantIndex);
        const subtotal = variantPrice * selectedQty;
        const removed = [];
        appliedPromos = appliedPromos.filter((pr) => {
          if (pr.minOrder && subtotal < pr.minOrder) {
            removed.push(pr.code);
            return false;
          }
          return true;
        });
        if (removed.length) {
          renderPromoTagsPD();
          const msgEl = document.getElementById("promoMsg");
          if (msgEl) {
            msgEl.style.color = "var(--red)";
            msgEl.textContent = `✗ ${removed.join(", ")} removed — order total is below the minimum.`;
          }
        }
      }

      /* ── DELIVERY ── */
      function selectDelivery(type) {
        selectedDelivery = type;
        document
          .getElementById("deliveryHome")
          .classList.toggle("active", type === "home");
        document
          .getElementById("deliveryOffice")
          .classList.toggle("active", type === "office");
        updateSummary();
      }

      /* ── ORDER SUMMARY — FIX: guard against no product, read variants via parseField ── */
      function updateSummary() {
        const p = selectedProduct;
        if (!p) return;

        const variants = parseField(p.variants);
        const v = variants[selectedVariantIndex];
        const variantPrice = getProductPrice(p, selectedVariantIndex);

        // Build readable label
        let variantLabel = "";
        if (v) {
          if (typeof v === "object") {
            variantLabel = v.weight ? ` (${v.weight}${v.unit || ""})` : "";
          }
        }

        let name = p.name + variantLabel;
        if (selectedFlavor) name += ` — ${selectedFlavor}`;

        document.getElementById("summaryProduct").textContent = name;
        document.getElementById("summaryPrice").textContent =
          `${variantPrice.toLocaleString("fr-DZ")} DA × ${selectedQty}`;

        const deliveryCosts = getDeliveryCost();
        const cost = deliveryCosts[selectedDelivery];
        document.getElementById("summaryDelivery").textContent =
          selectedWilayaCode
            ? `+${cost.toLocaleString("fr-DZ")} DA (${selectedDelivery === "home" ? "Home" : "Office"})`
            : "Select wilaya";

        const subtotal = variantPrice * selectedQty;
        const { discount, freeDelivery } = getPromoDiscount(subtotal, cost);
        const deliveryCharge = selectedWilayaCode
          ? freeDelivery
            ? 0
            : cost
          : 0;
        const total = subtotal + deliveryCharge - discount;

        if (freeDelivery) {
          document.getElementById("summaryDelivery").textContent = "FREE 🎉";
        }

        let promoLabel = "";
        if (appliedPromos.length && discount > 0) {
          promoLabel = `(−${discount.toLocaleString("fr-DZ")} DA) `;
        }
        document.getElementById("summaryTotal").textContent =
          promoLabel + total.toLocaleString("fr-DZ") + " DA";
      }

      /* ── PROMO CODE ── */
      function renderPromoTagsPD() {
        const container = document.getElementById("promoTagsPD");
        if (!container) return;
        container.innerHTML = appliedPromos
          .map((pr) => {
            let label = pr.code;
            if (pr.type === "percent") label += ` (${pr.value}% off)`;
            else if (pr.type === "fixed")
              label += ` (−${pr.value.toLocaleString("fr-DZ")} DA)`;
            else if (pr.type === "free_delivery") label += " (Free delivery)";
            return `<span style="display:inline-flex;align-items:center;gap:5px;background:#e6f4ec;color:#0a7c3e;border:1px solid #b2dfcc;border-radius:20px;padding:3px 10px;font-size:12px;font-weight:600;">
            ${escapeHtml(label)}
            <button onclick="removePromoPD('${escapeJsAttr(encodeURIComponent(pr.id))}')" style="background:none;border:none;cursor:pointer;color:#0a7c3e;font-size:14px;line-height:1;padding:0;margin-left:2px;">×</button>
          </span>`;
          })
          .join("");
      }

      function removePromoPD(id) {
        appliedPromos = appliedPromos.filter((pr) => pr.id !== id);
        renderPromoTagsPD();
        const msgEl = document.getElementById("promoMsg");
        if (msgEl) msgEl.textContent = "";
        updateSummary();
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
          const expiry = new Date(promo.expiry);
          expiry.setHours(23, 59, 59, 999);
          if (expiry < new Date()) {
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

        // Product link check
        const p = selectedProduct;
        const isGlobalPromo = promo.applyToAll === true || String(promo.applyToAll).toUpperCase() === "TRUE";
        if (!isGlobalPromo && p && p.promoCodeIds && p.promoCodeIds.length > 0) {
          if (!p.promoCodeIds.includes(promo.id)) {
            msgEl.style.color = "var(--red)";
            msgEl.textContent = "✗ This code is not valid for this product.";
            return;
          }
        }

        // Min order check
        const variantPrice = getProductPrice(p, selectedVariantIndex);
        const subtotal = variantPrice * selectedQty;
        if (promo.minOrder && subtotal < promo.minOrder) {
          msgEl.style.color = "var(--red)";
          msgEl.textContent = `✗ Minimum order of ${promo.minOrder.toLocaleString("fr-DZ")} DA required.`;
          return;
        }

        // All checks passed — add to stack
        appliedPromos.push(promo);
        input.value = "";
        msgEl.style.color = "#0a7c3e";
        if (promo.type === "percent")
          msgEl.textContent = `✓ Code applied! ${promo.value}% off`;
        else if (promo.type === "fixed")
          msgEl.textContent = `✓ Code applied! −${promo.value.toLocaleString("fr-DZ")} DA`;
        else if (promo.type === "free_delivery")
          msgEl.textContent = "✓ Code applied! Free delivery";
        renderPromoTagsPD();
        updateSummary();
      }

      function getPromoDiscount(subtotal, deliveryCost) {
        if (!appliedPromos.length) return { discount: 0, freeDelivery: false };
        let discount = 0;
        let freeDelivery = false;
        for (const pr of appliedPromos) {
          if (pr.type === "percent")
            discount += Math.round(subtotal * (pr.value / 100));
          else if (pr.type === "fixed")
            discount += Math.min(pr.value, subtotal);
          else if (pr.type === "free_delivery") freeDelivery = true;
        }
        // Cap discount at subtotal so total never goes negative
        discount = Math.min(discount, subtotal);
        return { discount, freeDelivery };
      }

      /* ══════════════════════════════════════════════════════
         ALGERIA WILAYA / COMMUNE DATA
      ══════════════════════════════════════════════════════ */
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
      let selectedWilayaCode = "";
      let selectedCommuneName = "";
      const dropdownState = { wilaya: false, commune: false };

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
        updateSummary();
      }

      function updateDeliveryPriceDisplay() {
        const costs = getDeliveryCost();
        const homePriceEl = document.querySelector(
          "#deliveryHome .delivery-option-price",
        );
        const officePriceEl = document.querySelector(
          "#deliveryOffice .delivery-option-price",
        );
        if (homePriceEl)
          homePriceEl.textContent = selectedWilayaCode
            ? `+${costs.home.toLocaleString("fr-DZ")} DA`
            : "—";
        if (officePriceEl)
          officePriceEl.textContent = selectedWilayaCode
            ? `+${costs.office.toLocaleString("fr-DZ")} DA`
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
        if (!selectedProduct || getCurrentStock() <= 0) return;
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
        if (
          phoneEl.value &&
          !/^(05|06|07)[0-9]{8}$/.test(phoneEl.value.trim().replace(/\s/g, ""))
        ) {
          phoneEl.classList.add("error");
          document.getElementById("phoneErr").textContent =
            "Enter a valid Algerian phone number (05x, 06x or 07x)";
          valid = false;
        }

        if (!valid) {
          showToast("Please fill all required fields");
          return;
        }

        const p = selectedProduct;
        const cost = getDeliveryCost()[selectedDelivery];
        const variantPrice = getProductPrice(p, selectedVariantIndex);
        const subtotal = variantPrice * selectedQty;
        const { discount, freeDelivery } = getPromoDiscount(subtotal, cost);
        const deliveryCharge = freeDelivery ? 0 : cost;
        const totalNum = subtotal + deliveryCharge - discount;
        const total = totalNum.toLocaleString("fr-DZ");
        const fullName = fullNameEl.value.trim();
        const phone = document.getElementById("phone").value.trim();
        const address = document.getElementById("address").value.trim();
        const wilayaData = WILAYAS[selectedWilayaCode];
        const wilayaName = wilayaData ? wilayaData.name : selectedWilayaCode;
        const variants = parseField(p.variants);
        const v = variants[selectedVariantIndex];
        const variantStr = v
          ? v.weight
            ? `${v.weight}${v.unit || ""}`
            : v.label || v.name || ""
          : "";

        const orderItemPayload = [
          {
            productId: p.id,
            name: p.name,
            flavor: selectedFlavor || "",
            variant: variantStr,
            qty: selectedQty,
            unitPrice: variantPrice,
            lineTotal: variantPrice * selectedQty,
          },
        ];

        const submitBtn = document.querySelector(".btn-order");
        if (submitBtn && submitBtn.disabled) return;
        if (submitBtn) { submitBtn.disabled = true; submitBtn.style.opacity = "0.6"; }

        let orderId = null;
        try {
          const res = await fetch("/api/submit-order", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "submitProductOrder",
              source: "product-detail",
              fullName,
              phone,
              address,
              wilaya: selectedWilayaCode
                ? `${selectedWilayaCode} - ${wilayaName}`
                : "",
              commune: selectedCommuneName,
              deliveryType: selectedDelivery,
              deliveryCost: deliveryCharge,
              promoCode: appliedPromos.map((pr) => pr.code).join(","),
              promoDiscount: discount,
              items: orderItemPayload,
              subtotal,
              total: totalNum,
            }),
          });
          const data = await res.json().catch(() => null);
          if (data && data.success && data.id) {
            orderId = data.id;
          } else if (data && data.success === false) {
            showToast(data.error || "Order failed. Please try again.");
          }
        } catch (err) {
          console.error("Order submission error:", err);
          showToast("Order failed. Please try again.");
        } finally {
          if (submitBtn) { submitBtn.disabled = false; submitBtn.style.opacity = ""; }
        }

        if (!orderId) return;

        document.getElementById("successMsg").innerHTML = `Thank you ${escapeHtml(fullName)}! Your order ID is <strong>${escapeHtml(orderId)}</strong>. Total: ${total} DA. We'll call you shortly to confirm.`;
        _receiptData = {
          orderId: String(orderId),
          fullName,
          phone,
          address,
          wilaya: selectedWilayaCode ? `${selectedWilayaCode} - ${wilayaName}` : "",
          commune: selectedCommuneName,
          deliveryType: selectedDelivery,
          deliveryCost: deliveryCharge,
          promoCode: appliedPromos.map((pr) => pr.code).join(","),
          promoDiscount: discount,
          items: orderItemPayload,
          subtotal,
          total: totalNum,
        };
        const rBtn = document.getElementById("downloadReceiptBtn");
        if (rBtn) { rBtn.style.display = "inline-flex"; }
        document.getElementById("successOverlay").classList.add("show");
        }

      function closeSuccess() {
        document.getElementById("successOverlay").classList.remove("show");
        window.location.href = "/supplements/products";
      }

      // Captured order snapshot for the printable receipt (set on successful submit).
      let _receiptData = null;

      function escapeHtml(v) {
        return String(v == null ? "" : v)
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;")
          .replace(/'/g, "&#39;");
      }

      // Admin-authored rich text is intentionally HTML, but it must not be able
      // to introduce scripts, event handlers, plugins or remote CSS. Unknown
      // elements are unwrapped; active content is dropped entirely.
      const RICH_TEXT_ALLOWED = new Set([
        "b", "strong", "i", "em", "u", "s", "strike", "p", "br", "div", "span",
        "ul", "ol", "li", "h1", "h2", "h3", "h4", "h5", "h6", "blockquote",
        "table", "thead", "tbody", "tfoot", "tr", "td", "th", "a", "img", "hr",
        "sup", "sub", "small",
      ]);
      const RICH_TEXT_DROP = new Set([
        "script", "style", "iframe", "object", "embed", "svg", "math", "form",
        "input", "button", "textarea", "select", "option", "link", "meta",
        "base", "template", "noscript", "audio", "video", "source", "track",
        "canvas", "applet", "frame", "frameset", "portal", "title", "head",
      ]);
      const SAFE_RICH_URL = /^(https?:\/\/|\/\/|\/)/i;
      // Admin editors paste screenshots as inline base64 images. Those are safe
      // to render, but only for raster formats and only on <img src> (never on
      // href, CSS url() or anything script-adjacent).
      const SAFE_RICH_INLINE_IMG = /^data:image\/(?:png|jpe?g|gif|webp|avif|bmp);base64,[a-z0-9+/=\s]+$/i;
      const SAFE_STYLE_DECL = new Set([
        "text-align", "vertical-align", "border", "border-collapse", "border-spacing",
        "padding", "margin", "width", "height", "max-width", "color",
        "background-color", "font-weight", "font-size", "font-style",
        "text-decoration", "white-space", "border-color", "border-style", "border-width",
      ]);

      function safeRichUrl(value, allowInlineImage) {
        const v = String(value || "").trim();
        if (SAFE_RICH_URL.test(v)) return true;
        return Boolean(allowInlineImage) && SAFE_RICH_INLINE_IMG.test(v);
      }

      function sanitizeRichStyle(value) {
        return String(value || "")
          .split(";")
          .map((decl) => decl.trim())
          .filter(Boolean)
          .map((decl) => {
            const idx = decl.indexOf(":");
            if (idx < 0) return "";
            const prop = decl.slice(0, idx).trim().toLowerCase();
            const val = decl.slice(idx + 1).trim().toLowerCase();
            if (!/^[a-z-]+$/.test(prop) || !SAFE_STYLE_DECL.has(prop)) return "";
            if (!/^[^\x00-\x1f<>\\"'{}]+$/.test(val) || /url\s*\(|expression\s*\(|@import/.test(val)) return "";
            return `${prop}: ${val}`;
          })
          .filter(Boolean)
          .join("; ");
      }

      function sanitizeRichText(html) {
        const raw = String(html == null ? "" : html);
        if (!raw) return "";
        if (typeof DOMParser === "undefined") return escapeHtml(raw);
        const parsed = new DOMParser().parseFromString(raw, "text/html");
        const ELEMENT_NODE = 1;
        const TEXT_NODE = 3;

        function cleanNode(node) {
          if (node.nodeType === TEXT_NODE) return document.createTextNode(node.nodeValue || "");
          if (node.nodeType !== ELEMENT_NODE) return null;
          const tag = node.nodeName.toLowerCase();
          if (RICH_TEXT_DROP.has(tag)) return null;

          const keepTag = RICH_TEXT_ALLOWED.has(tag);
          const out = keepTag ? document.createElement(tag) : document.createDocumentFragment();
          if (keepTag) {
            Array.from(node.attributes || []).forEach((attr) => {
              const name = attr.name.toLowerCase();
              const value = attr.value || "";
              if (name.indexOf("on") === 0) return;
              if (name === "style") {
                const safe = sanitizeRichStyle(value);
                if (safe) out.setAttribute("style", safe);
              } else if (name === "href" && tag === "a") {
                if (safeRichUrl(value)) out.setAttribute("href", value);
              } else if (name === "src" && tag === "img") {
                if (safeRichUrl(value, true)) out.setAttribute("src", value);
              } else if ((name === "alt" || name === "title" || name === "width" ||
                          name === "height" || name === "colspan" || name === "rowspan") &&
                         !/[\x00-\x1f<>"']/.test(value)) {
                out.setAttribute(name, value);
              }
            });
          }
          Array.from(node.childNodes || []).forEach((childNode) => {
            const child = cleanNode(childNode);
            if (child) out.appendChild(child);
          });
          return out;
        }

        const container = document.createElement("div");
        Array.from((parsed.body && parsed.body.childNodes) || []).forEach((childNode) => {
          const node = cleanNode(childNode);
          if (node) container.appendChild(node);
        });
        return container.innerHTML;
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

      function scrollToOrderForm() {
        const formTitle = document.querySelector('.order-form-title');
        if (formTitle) {
          const y = formTitle.getBoundingClientRect().top + window.scrollY - 80;
          window.scrollTo({ top: y, behavior: 'smooth' });
        }
      }

      /* ══════════════════════════════════════════════════════
         I18N
      ══════════════════════════════════════════════════════ */
      const i18n = {
        en: {
          "nav.home": "Home",
          "nav.products": "Products",
          "nav.contact": "Contact",
          "detail.weight": "SIZE",
          "detail.flavor": "Flavor",
          "detail.about": "About this product",
          "form.fullName": "Full Name",
          "form.phone": "Phone Number",
          "form.wilaya": "Wilaya",
          "form.commune": "Commune",
          "form.deliveryType": "Delivery Type",
          "form.address": "Address (Optional)",
          "form.homeDelivery": "🏠 Home Delivery",
          "form.officePick": "📦 Office Pickup",
          "form.deliveredDoor": "Delivered to your door",
          "form.pickupOffice": "Pickup at nearest office",
          "form.selectWilaya": "Select wilaya…",
          "form.selectWilayaFirst": "Select wilaya first",
          "form.orderNow": "Order Now",
          "form.orderSummary": "Order Summary",
          "form.product": "Product",
          "form.price": "Price",
          "form.delivery": "Delivery",
          "form.total": "Total",
          "form.addToCart": "ADD TO CART",
          "form.confirmOrder": "CONFIRM ORDER",
          "section.alsoLike": "You May Also Like",
          "footer.brand.desc":
            "Algeria's premier destination for authentic sports nutrition. We bring world-class supplements directly to your door.",
          "footer.links": "Quick Links",
          "footer.shipping": "Shipping Policy",
          "footer.returns": "Returns",
          "footer.categories": "Categories",
          "footer.contact": "Send a Message",
          "footer.rights": "All rights reserved.",
          "form.name": "Your Name",
          "form.email": "Email / Phone",
          "form.message": "Message",
          "form.send": "Send Message",
          "shipping.title": "Shipping Policy",
          "shipping.item1.title": "Nationwide Delivery",
          "shipping.item1.text": "We deliver to all 58 wilayas across Algeria via Imir Logistics.",
          "shipping.item2.title": "Free Delivery",
          "shipping.item2.text": "Orders over 15,000 DA enjoy free delivery!",
          "shipping.item3.title": "Standard Timing",
          "shipping.item3.text": "Orders are processed within 24 hours.",
          "returns.title": "Returns & Refunds",
          "returns.item1.title": "Return Policy",
          "returns.item1.text": "You have 1 day to return a product. Items must be unopened.",
          "returns.item2.title": "Easy Process",
          "returns.item2.text": "Contact us via WhatsApp or Instagram to initiate a return.",
          "returns.item3.title": "Refund Method",
          "returns.item3.text": "We offer exchanges for other products or store credit.",
          "toast.sent": "Message sent! We'll reply soon.",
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
          "breadcrumb.home": "Home",
          "breadcrumb.products": "Products",
          "success.title": "Order Placed!",
          "detail.bulkLabel": "Wholesale Pricing",
          "detail.bulkNotice": "Ordering 5 or more? Contact us on WhatsApp for a special wholesale discount!",
          "success.back": "Back to Products",
          "success.downloadReceipt": "Download Receipt",
        },
        fr: {
          "nav.home": "Accueil",
          "nav.products": "Produits",
          "nav.contact": "Contact",
          "detail.weight": "Taille",
          "detail.flavor": "Saveur",
          "detail.about": "À propos du produit",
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
          "form.orderNow": "Commander Maintenant",
          "form.orderSummary": "Récapitulatif",
          "form.product": "Produit",
          "form.price": "Prix",
          "form.delivery": "Livraison",
          "form.total": "Total",
          "form.addToCart": "AJOUTER AU PANIER",
          "form.confirmOrder": "CONFIRMER LA COMMANDE",
          "section.alsoLike": "Vous Aimerez Aussi",
          "footer.brand.desc":
            "La première destination algérienne pour la nutrition sportive authentique.",
          "footer.links": "Liens Rapides",
          "footer.shipping": "Politique de livraison",
          "footer.returns": "Retours",
          "footer.categories": "Catégories",
          "footer.contact": "Envoyer un Message",
          "footer.rights": "Tous droits réservés.",
          "form.name": "Votre Nom",
          "form.email": "Email / Téléphone",
          "form.message": "Message",
          "form.send": "Envoyer",
          "shipping.title": "Politique de livraison",
          "shipping.item1.title": "Livraison Nationale",
          "shipping.item1.text": "Nous livrons dans les 58 wilayas d'Algérie via Imir Logistics.",
          "shipping.item2.title": "Livraison Gratuite",
          "shipping.item2.text": "Les commandes de plus de 15 000 DA bénéficient de la livraison gratuite !",
          "shipping.item3.title": "Délais Standards",
          "shipping.item3.text": "Les commandes sont traitées sous 24h.",
          "returns.title": "Retours & Remboursements",
          "returns.item1.title": "Politique de Retour",
          "returns.item1.text": "Vous avez 1 jour pour retourner un produit.",
          "returns.item2.title": "Processus Facile",
          "returns.item2.text": "Contactez-nous via WhatsApp or Instagram.",
          "returns.item3.title": "Mode de Remboursement",
          "returns.item3.text": "Nous proposons des échanges ou un avoir.",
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
          "breadcrumb.home": "Accueil",
          "breadcrumb.products": "Produits",
          "detail.bulkLabel": "Prix de Gros",
          "detail.bulkNotice": "Vous en commandez 3 ou plus ? Contactez-nous sur WhatsApp pour une remise spéciale !",
          "success.title": "Commande Passée !",
          "success.back": "Retour aux Produits",
          "success.downloadReceipt": "Télécharger le reçu",
        },
        ar: {
          "nav.home": "الرئيسية",
          "nav.products": "المنتجات",
          "nav.contact": "اتصل بنا",
          "detail.weight": "الحجم",
          "detail.flavor": "النكهة",
          "detail.about": "عن هذا المنتج",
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
          "form.orderNow": "اطلب الآن",
          "form.orderSummary": "ملخص الطلب",
          "form.product": "المنتج",
          "form.price": "السعر",
          "form.delivery": "التوصيل",
          "form.total": "المجموع",
          "form.addToCart": "أضف إلى السلة",
          "form.confirmOrder": "تأكيد الطلب",
          "section.alsoLike": "قد يعجبك أيضاً",
          "footer.brand.desc":
            "وجهتك الأولى في الجزائر للمكملات الرياضية الأصيلة.",
          "footer.links": "روابط سريعة",
          "footer.shipping": "سياسة الشحن",
          "footer.returns": "الإرجاع",
          "footer.categories": "الفئات",
          "footer.contact": "أرسل رسالة",
          "footer.rights": "جميع الحقوق محفوظة.",
          "form.name": "اسمك",
          "form.email": "البريد / الهاتف",
          "form.message": "رسالتك",
          "form.send": "إرسال",
          "shipping.title": "سياسة الشحن",
          "shipping.item1.title": "توصيل وطني",
          "shipping.item1.text": "نوصّل إلى جميع الولايات الـ 58 في الجزائر عبر إيمير للوجستيك.",
          "shipping.item2.title": "توصيل مجاني",
          "shipping.item2.text": "الطلبات التي تتجاوز 15,000 دج تستفيد من توصيل مجاني!",
          "shipping.item3.title": "التوقيت القياسي",
          "shipping.item3.text": "يتم معالجة الطلبات خلال 24 ساعة.",
          "returns.title": "الإرجاع والاسترداد",
          "returns.item1.title": "سياسة الإرجاع",
          "returns.item1.text": "لديك 1 أيام لإرجاع المنتج. يجب أن تكون المنتجات غير مفتوحة.",
          "returns.item2.title": "عملية سهلة",
          "returns.item2.text": "اتصل بنا عبر واتساب أو إنستغرام لبدء عملية الإرجاع.",
          "returns.item3.title": "طريقة الاسترداد",
          "returns.item3.text": "نقدم خيارات الاستبدال بمنتجات أخرى أو رصيد متجر.",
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
          "breadcrumb.home": "الرئيسية",
          "breadcrumb.products": "المنتجات",
          "detail.bulkLabel": "سعر الجملة",
          "detail.bulkNotice": "هل تطلب 3 قطع أو أكثر؟ اتصل بنا عبر واتساب للحصول على خصم خاص للجملة!",
          "success.title": "تم تقديم الطلب!",
          "success.back": "العودة إلى المنتجات",
          "success.downloadReceipt": "تحميل الوصل",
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
      }

      /* ══════════════════════════════════════════════════════
         UI HELPERS
      ══════════════════════════════════════════════════════ */
      /* ══ CART — localStorage persistence ══ */
      const CART_KEY = "bybens_cart";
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
      function _itemMaxQty(item) {
        const pid = item.productId || item.id;
        const product = _allProducts.find(
          (p) => p.id === pid || p.productId === pid,
        );
        if (!product) return 5;
        const variants = parseField(product.variants);
        const variantLabels = variants.map((v) =>
          typeof v === "object"
            ? v.weight
              ? `${v.weight}${v.unit || ""}`
              : v.label || v.name || ""
            : String(v),
        );
        const vIdx = Math.max(0, variantLabels.indexOf(item.variant));
        const v = variants[vIdx];
        if (v && typeof v === "object" && v.flavorStock && item.flavor) {
          const s = Number(v.flavorStock[item.flavor]);
          return Math.min(5, isNaN(s) ? 5 : Math.max(1, s));
        }
        const flavorObjs = parseField(product.flavors).map((f) =>
          typeof f === "object"
            ? { name: f.name || "", qty: f.qty || 0 }
            : { name: String(f), qty: 0 },
        );
        if (flavorObjs.some((fo) => fo.qty > 0) && item.flavor) {
          const fo = flavorObjs.find((f) => f.name === item.flavor);
          if (fo) return Math.min(5, Math.max(1, fo.qty));
        }
        const stock = Number(product.stock);
        return Math.min(5, isNaN(stock) || stock <= 0 ? 5 : Math.max(1, stock));
      }

      function cartQty(idx, d) {
        const items = cartGet();
        if (!items[idx]) return;
        items[idx].qty = Math.min(
          _itemMaxQty(items[idx]),
          Math.max(1, items[idx].qty + d),
        );
        cartSave(items);
        cartUpdateBadge();
        _renderCartDrawer();
      }
      function cartRemove(idx) {
        const items = cartGet();
        items.splice(idx, 1);
        cartSave(items);
        cartUpdateBadge();
        _renderCartDrawer();
      }
      function cartCheckout() {
        window.location.href = "/supplements/checkout";
      }
      function addToCartFromDetail() {
        if (!selectedProduct) return;
        const p = selectedProduct;
        if (getCurrentStock() <= 0) return;
        const variants = parseField(p.variants);
        const v = variants[selectedVariantIndex];
        const unitPrice = getProductPrice(p, selectedVariantIndex);
        let variantLabel = "";
        if (v && typeof v === "object")
          variantLabel = v.weight ? `${v.weight}${v.unit || ""}` : "";
        const items = cartGet();
        const key = `${p.id}__${selectedVariantIndex}__${selectedFlavor}`;
        const existing = items.find((i) => i.key === key);
        if (existing) {
          existing.qty = Math.min(
            _itemMaxQty(existing),
            existing.qty + selectedQty,
          );
        } else {
          items.push({
            key,
            id: p.id,
            name: p.name,
            variant: variantLabel,
            flavor: selectedFlavor || "",
            unitPrice,
            qty: selectedQty,
            imageUrl:
              (Array.isArray(p.imageUrl) ? p.imageUrl[0] : p.imageUrl) || "",
          });
        }
        cartSave(items);
        cartUpdateBadge();
        // Open cart drawer to confirm
        if (!_cartOpen) toggleCart();
        else _renderCartDrawer();
      }

      /* ── ADD-TO-CART MODAL (also-like) ── */
      let _atcProduct = null,
        _atcQty = 1,
        _atcFlavor = "",
        _atcFlavorObjs = [],
        _atcVariantIdx = 0;
      function openAddToCartModal(productId) {
        const p = _allProducts.find((x) => String(x.id) === String(productId));
        if (!p) return;
        _atcProduct = p;
        _atcQty = 1;
        _atcFlavor = "";
        _atcVariantIdx = 0;
        const _atcImg0 = Array.isArray(p.imageUrl) ? p.imageUrl[0] : p.imageUrl;
        document.getElementById("atcImg").innerHTML = _atcImg0
          ? `<img src="${safeImageUrl(_atcImg0)}" alt="${escapeHtml(p.name)}">`
          : `<svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 21V9"/></svg>`;
        document.getElementById("atcName").textContent = p.name;
        _atcRefreshPrice();
        _atcFlavorObjs = parseField(p.flavors)
          .map((f) =>
            typeof f === "object"
              ? { name: f.name || f.label || "", qty: f.qty || 0 }
              : { name: String(f), qty: 0 },
          )
          .filter((fo) => fo.name);
        document.getElementById("atcFlavorSection").style.display =
          _atcFlavorObjs.length ? "" : "none";
        _atcRenderFlavorOptions();
        const variants = parseField(p.variants);
        const weightSec = document.getElementById("atcWeightSection");
        if (variants.length) {
          document.getElementById("atcWeightOptions").innerHTML = variants
            .map((v, i) => {
              const lbl =
                typeof v === "object"
                  ? v.weight
                    ? `${v.weight}${v.unit || ""}`
                    : v.label || v.name || `Option ${i + 1}`
                  : String(v);
              return `<button class="atc-option${i === 0 ? " active" : ""}" onclick="atcPickVariant(this,${i})">${escapeHtml(lbl)}</button>`;
            })
            .join("");
          weightSec.style.display = "";
        } else {
          weightSec.style.display = "none";
        }
        document.getElementById("atcQtyVal").textContent = 1;
        document.getElementById("atcOverlay").classList.add("open");
        document.body.style.overflow = "hidden";
      }
      function _atcRenderFlavorOptions() {
        const p = _atcProduct;
        if (!p || !_atcFlavorObjs.length) return;
        const variants = parseField(p.variants);
        const v = variants[_atcVariantIdx];
        const hasFlavorStock =
          v && typeof v === "object" && v.flavorStock !== undefined;
        const hasOldQty =
          !hasFlavorStock && _atcFlavorObjs.some((fo) => fo.qty > 0);
        const isOOS = (fo) => {
          if (hasFlavorStock)
            return (
              v.flavorStock[fo.name] !== undefined &&
              v.flavorStock[fo.name] <= 0
            );
          if (hasOldQty) return fo.qty <= 0;
          return false;
        };
        const firstAvail =
          _atcFlavorObjs.find((fo) => !isOOS(fo)) || _atcFlavorObjs[0];
        if (!_atcFlavor || isOOS({ name: _atcFlavor }))
          _atcFlavor = firstAvail.name;
        document.getElementById("atcFlavorOptions").innerHTML = _atcFlavorObjs
          .map((fo) => {
            const oos = isOOS(fo);
            const active = fo.name === _atcFlavor;
            return `<button class="atc-option${active ? " active" : ""}" ${oos ? 'disabled style="opacity:.4;cursor:not-allowed;text-decoration:line-through;"' : `onclick="atcPickFlavor(this,'${escapeJsAttr(fo.name)}')"`}>${escapeHtml(fo.name)}${oos ? " (OOS)" : ""}</button>`;
          })
          .join("");
      }
      function _atcRefreshPrice() {
        const p = _atcProduct;
        if (!p) return;
        const v = parseField(p.variants)[_atcVariantIdx];
        const base = (v && typeof v === "object" && Number(v.price)) ? Number(v.price) : (Number(p.price) || 0);
        const disc = Number(p.discount) || 0;
        const final = disc > 0 ? (disc <= 100 ? Math.max(0, Math.round(base * (1 - disc / 100))) : Math.max(0, Math.round(base - disc))) : base;
        document.getElementById("atcPrice").textContent =
          final > 0 ? `${final.toLocaleString()} DA` : "";
      }
      function atcPickFlavor(btn, f) {
        document
          .querySelectorAll("#atcFlavorOptions .atc-option")
          .forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        _atcFlavor = f;
        _atcQty = 1;
        document.getElementById("atcQtyVal").textContent = 1;
      }
      function atcPickVariant(btn, idx) {
        document
          .querySelectorAll("#atcWeightOptions .atc-option")
          .forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        _atcVariantIdx = idx;
        _atcRefreshPrice();
        _atcRenderFlavorOptions();
      }
      function _atcCurrentFlavorQty() {
        const p = _atcProduct;
        if (!p) return 5;
        const variants = parseField(p.variants);
        const v = variants[_atcVariantIdx];
        if (v && typeof v === "object" && v.flavorStock && _atcFlavor)
          return Number(v.flavorStock[_atcFlavor]) || 0;
        if (!_atcFlavorObjs.length || !_atcFlavorObjs.some((fo) => fo.qty > 0))
          return Number(p.stock) || 5;
        const fo = _atcFlavorObjs.find((f) => f.name === _atcFlavor);
        return fo ? fo.qty : 1;
      }
      function atcChangeQty(d) {
        const maxQty = Math.min(5, _atcCurrentFlavorQty());
        _atcQty = Math.min(maxQty, Math.max(1, _atcQty + d));
        document.getElementById("atcQtyVal").textContent = _atcQty;
      }
      function closeAddToCartModal() {
        document.getElementById("atcOverlay").classList.remove("open");
        document.body.style.overflow = "";
      }
      function confirmAddToCart() {
        const p = _atcProduct;
        if (!p) return;
        const variants = parseField(p.variants);
        const v = variants[_atcVariantIdx];
        const base = (v && typeof v === "object" && Number(v.price)) ? Number(v.price) : (Number(p.price) || 0);
        const disc = Number(p.discount) || 0;
        const unitPrice = disc > 0 ? (disc <= 100 ? Math.max(0, Math.round(base * (1 - disc / 100))) : Math.max(0, Math.round(base - disc))) : base;
        const variantLabel = v
          ? typeof v === "object"
            ? v.weight
              ? `${v.weight}${v.unit || ""}`
              : v.label || v.name || ""
            : String(v)
          : "";
        const items = cartGet();
        const existing = items.find(
          (i) =>
            i.productId === p.id &&
            i.flavor === _atcFlavor &&
            i.variant === variantLabel,
        );
        if (existing) {
          existing.qty = Math.min(
            _itemMaxQty(existing),
            existing.qty + _atcQty,
          );
        } else {
          items.push({
            productId: p.id,
            name: p.name,
            imageUrl:
              (Array.isArray(p.imageUrl) ? p.imageUrl[0] : p.imageUrl) || "",
            unitPrice,
            qty: _atcQty,
            flavor: _atcFlavor,
            variant: variantLabel,
          });
        }
        cartSave(items);
        cartUpdateBadge();
        closeAddToCartModal();
        if (!_cartOpen) toggleCart();
        else _renderCartDrawer();
      }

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

      function handleSearch(query) {
        const dropdown = document.getElementById("searchDropdown");
        const q = (query || "").trim().toLowerCase();
        if (!q) {
          dropdown.classList.remove("open");
          dropdown.innerHTML = "";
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

        if (!matches.length) {
          dropdown.innerHTML = `<div class="search-drop-empty">No results for "${escapeHtml(query)}"</div>`;
          dropdown.classList.add("open");
          return;
        }

        dropdown.innerHTML = matches
          .map((p) => {
            const price = getProductPrice(p, 0).toLocaleString("fr-DZ");
            const _t0 = Array.isArray(p.imageUrl) ? p.imageUrl[0] : p.imageUrl;
            const thumb = _t0
              ? `<img src="${safeImageUrl(_t0)}" alt="${escapeHtml(p.name)}" />`
              : `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--gray-300)" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 21V9"/></svg>`;
            return `
            <div class="search-drop-item" onclick="closeSearchDropdown(); window.location.href='/supplements/product-detail?id=${escapeJsAttr(encodeURIComponent(p.id))}'">
              <div class="search-drop-thumb">${thumb}</div>
              <div class="search-drop-info">
                <p class="search-drop-brand">${escapeHtml(p.brand || "")}</p>
                <p class="search-drop-name">${escapeHtml(p.name)}</p>
              </div>
              <span class="search-drop-price">${price} DA</span>
            </div>`;
          })
          .join("");
        dropdown.classList.add("open");
      }

      function closeSearchDropdown() {
        const dropdown = document.getElementById("searchDropdown");
        if (dropdown) {
          dropdown.classList.remove("open");
          dropdown.innerHTML = "";
        }
        const input = document.getElementById("searchInput");
        if (input) input.value = "";
      }

      document
        .getElementById("searchInput")
        .addEventListener("keydown", (e) => {
          if (e.key === "Escape") closeSearchDropdown();
          if (e.key === "Enter") {
            const q = e.target.value.trim();
            if (q) {
              closeSearchDropdown();
              window.location.href = `/supplements/products?q=${encodeURIComponent(q)}`;
            }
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
        const inp = document.getElementById("mobileSearchInput");
        if (inp) inp.value = "";
        const res = document.getElementById("mobileSearchResults");
        if (res) res.innerHTML = `<p style="font-size:13px;color:var(--gray-400);text-align:center;margin-top:40px;">Start typing to search products…</p>`;
      }

      function handleMobileSearch(query) {
        const results = document.getElementById("mobileSearchResults");
        const q = (query || "").trim().toLowerCase();
        if (!q) {
          results.innerHTML = `<p style="font-size:13px;color:var(--gray-400);text-align:center;margin-top:40px;">Start typing to search products…</p>`;
          return;
        }
        const matches = _allProducts.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            (p.brand || "").toLowerCase().includes(q) ||
            parseField(p.flavors).some((f) =>
              (typeof f === "object" ? f.name || "" : String(f)).toLowerCase().includes(q)
            )
        );
        if (!matches.length) {
          results.innerHTML = `<p style="font-size:13px;color:var(--gray-400);text-align:center;margin-top:40px;">No results for "${escapeHtml(query)}"</p>`;
          return;
        }
        results.innerHTML = matches.map((p) => {
          const price = getProductPrice(p, 0).toLocaleString("fr-DZ");
          const _t0 = Array.isArray(p.imageUrl) ? p.imageUrl[0] : p.imageUrl;
          const thumb = _t0
            ? `<img src="${safeImageUrl(_t0)}" alt="${escapeHtml(p.name)}" style="width:48px;height:48px;object-fit:cover;border-radius:8px;flex-shrink:0;" />`
            : `<div style="width:48px;height:48px;border-radius:8px;background:var(--gray-100);flex-shrink:0;display:flex;align-items:center;justify-content:center;"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--gray-300)" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M3 9h18M9 21V9"/></svg></div>`;
          return `<div onclick="closeMobileSearch(); window.location.href='/supplements/product-detail?id=${escapeJsAttr(encodeURIComponent(p.id))}'"
            style="display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid var(--gray-100);cursor:pointer;">
            ${thumb}
            <div style="flex:1;min-width:0;">
              <p style="font-size:12px;color:var(--gray-400);margin:0 0 2px;">${escapeHtml(p.brand || "")}</p>
              <p style="font-size:14px;font-weight:600;color:var(--gray-800);margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(p.name)}</p>
            </div>
            <span style="font-size:13px;font-weight:700;color:var(--red);flex-shrink:0;">${price} DA</span>
          </div>`;
        }).join("");

        const mobileInput = document.getElementById("mobileSearchInput");
        if (mobileInput && !mobileInput._keydownBound) {
          mobileInput._keydownBound = true;
          mobileInput.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
              const v = e.target.value.trim();
              if (v) { closeMobileSearch(); window.location.href = `/supplements/products?q=${encodeURIComponent(v)}`; }
            }
            if (e.key === "Escape") closeMobileSearch();
          });
        }
      }

      /* ── TOAST ── */
      let toastTimer;
      function showToast(msg) {
        const toast = document.getElementById("toast");
        document.getElementById("toastMsg").textContent = msg;
        toast.classList.add("show");
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove("show"), 3000);
      }

      /* ── SCROLL ── */
      window.addEventListener(
        "scroll",
        () => {
          document
            .getElementById("site-header")
            .classList.toggle("scrolled", window.scrollY > 12);
          document
            .getElementById("scrollTop")
            .classList.toggle("visible", window.scrollY > 400);
            
          // Sticky Buy Bar Logic
          if (window.innerWidth <= 900) {
            const stickyBar = document.getElementById("stickyBuyBar");
            const formTitle = document.querySelector(".order-form-title");
            if (stickyBar && formTitle) {
              const rect = formTitle.getBoundingClientRect();
              // Show bar if scrolled past 400px AND the form is NOT yet fully in view or user scrolled past it.
              // Actually, we want it to disappear when the form comes into view.
              // rect.top is the distance from viewport top.
              // So if rect.top < window.innerHeight, the form is on screen.
              if (window.scrollY > 400 && rect.top > window.innerHeight) {
                stickyBar.classList.add("sbb-visible");
                document.body.classList.add("has-sticky-bar");
              } else {
                stickyBar.classList.remove("sbb-visible");
                document.body.classList.remove("has-sticky-bar");
              }
            }
          }
        },
        { passive: true },
      );

      /* ══════════════════════════════════════════════════════
         INIT
      ══════════════════════════════════════════════════════ */
      document.addEventListener("DOMContentLoaded", () => {
        cartUpdateBadge();
        populateWilayas();
        loadProductData();

        const savedLang = localStorage.getItem("bybens_lang") || "en";
        if (savedLang !== "en") switchLang(savedLang);
      });
