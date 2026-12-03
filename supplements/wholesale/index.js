(function () {
  'use strict';

  // Keep the secret key in memory only: strip it from the address bar so it is
  // not left in browser history, screenshots or copied URLs.
  var linkKey = new URLSearchParams(window.location.search).get('k') || '';
  if (linkKey) {
    window.history.replaceState(null, '', window.location.pathname);
  }

  var lockScreen = document.getElementById('lockScreen');
  var catalogScreen = document.getElementById('catalogScreen');
  var form = document.getElementById('unlockForm');
  var passwordInput = document.getElementById('passwordInput');
  var togglePassword = document.getElementById('togglePassword');
  var unlockButton = document.getElementById('unlockButton');
  var statusMessage = document.getElementById('statusMessage');
  var productGrid = document.getElementById('productGrid');
  var productCount = document.getElementById('productCount');

  function setStatus(message, kind) {
    statusMessage.textContent = message || '';
    statusMessage.className = 'status' + (kind ? ' ' + kind : '');
  }

  function showLock() {
    lockScreen.hidden = false;
    catalogScreen.hidden = true;
  }

  function money(value) {
    try {
      return new Intl.NumberFormat('en-US').format(Number(value) || 0);
    } catch (_) {
      return String(value || 0);
    }
  }

  function imageList(product) {
    var urls = Array.isArray(product.imageUrls) ? product.imageUrls.filter(Boolean) : [];
    if (!urls.length && product.imageUrl) urls = [String(product.imageUrl)];
    return urls.map(function (url) { return String(url); });
  }

  function buildGallery(product) {
    var imageWrap = document.createElement('div');
    imageWrap.className = 'image-wrap';

    var urls = imageList(product);
    if (!urls.length) {
      imageWrap.classList.add('no-image');
      return imageWrap;
    }

    var track = document.createElement('div');
    track.className = 'image-track';
    track.setAttribute('role', 'group');
    track.setAttribute('aria-label', 'Product pictures');

    urls.forEach(function (url, index) {
      var slide = document.createElement('div');
      slide.className = 'image-slide';
      var img = document.createElement('img');
      img.src = url;
      img.alt = String(product.name || '') + (urls.length > 1 ? ' - picture ' + (index + 1) : '');
      img.loading = index === 0 ? 'eager' : 'lazy';
      img.draggable = false;
      img.onerror = function () {
        slide.classList.add('is-broken');
        img.remove();
      };
      slide.appendChild(img);
      track.appendChild(slide);
    });

    imageWrap.appendChild(track);

    if (urls.length > 1) {
      var dots = [];
      var current = 0;

      var setActive = function (index) {
        current = index;
        dots.forEach(function (dot, i) {
          dot.classList.toggle('active', i === index);
          dot.setAttribute('aria-current', i === index ? 'true' : 'false');
        });
      };

      var goTo = function (index) {
        var target = Math.max(0, Math.min(urls.length - 1, index));
        setActive(target);
        track.scrollTo({ left: target * track.clientWidth, behavior: 'smooth' });
      };

      var syncDots = function () {
        var width = track.clientWidth || 1;
        var index = Math.max(0, Math.min(urls.length - 1, Math.round(track.scrollLeft / width)));
        if (index !== current) setActive(index);
      };

      var prev = document.createElement('button');
      prev.type = 'button';
      prev.className = 'image-nav prev';
      prev.setAttribute('aria-label', 'Previous picture');
      prev.textContent = '\u2039';
      prev.addEventListener('click', function () { goTo(current - 1); });

      var next = document.createElement('button');
      next.type = 'button';
      next.className = 'image-nav next';
      next.setAttribute('aria-label', 'Next picture');
      next.textContent = '\u203A';
      next.addEventListener('click', function () { goTo(current + 1); });

      var dotWrap = document.createElement('div');
      dotWrap.className = 'image-dots';
      urls.forEach(function (_, index) {
        var dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'image-dot' + (index === 0 ? ' active' : '');
        dot.setAttribute('aria-label', 'Show picture ' + (index + 1));
        dot.setAttribute('aria-current', index === 0 ? 'true' : 'false');
        dot.addEventListener('click', function () { goTo(index); });
        dotWrap.appendChild(dot);
        dots.push(dot);
      });

      track.addEventListener('scroll', syncDots, { passive: true });
      window.addEventListener('resize', syncDots);

      imageWrap.appendChild(prev);
      imageWrap.appendChild(next);
      imageWrap.appendChild(dotWrap);
    }

    return imageWrap;
  }

  function renderProducts(products) {
    productGrid.replaceChildren();

    if (!products.length) {
      var empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'No products are available yet. Please check back later.';
      productGrid.appendChild(empty);
      productCount.textContent = '0 products';
      return;
    }

    products.forEach(function (product) {
      var card = document.createElement('article');
      card.className = 'product-card';

      var imageWrap = buildGallery(product);

      var body = document.createElement('div');
      body.className = 'product-body';

      var name = document.createElement('h2');
      name.className = 'product-name';
      name.textContent = String(product.name || '');

      var description = document.createElement('p');
      description.className = 'product-description';
      description.textContent = String(product.description || '');

      var price = document.createElement('div');
      price.className = 'product-price';
      price.appendChild(document.createTextNode(money(product.price)));
      var unit = document.createElement('small');
      unit.textContent = 'DA';
      price.appendChild(unit);

      body.appendChild(name);
      body.appendChild(description);
      body.appendChild(price);
      card.appendChild(imageWrap);
      card.appendChild(body);
      productGrid.appendChild(card);
    });

    productCount.textContent = products.length + (products.length === 1 ? ' product' : ' products');
  }

  function showCatalog(products) {
    renderProducts(products);
    lockScreen.hidden = true;
    catalogScreen.hidden = false;
  }

  async function loadCatalog() {
    try {
      var res = await fetch('/api/config?wholesale=products', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (res.ok) {
        var data = await res.json();
        showCatalog(Array.isArray(data.products) ? data.products : []);
        return { ok: true };
      }
      return { ok: false, status: res.status };
    } catch (_) {
      return { ok: false, status: 0 };
    }
  }

  togglePassword.addEventListener('click', function () {
    var reveal = passwordInput.type === 'password';
    passwordInput.type = reveal ? 'text' : 'password';
    togglePassword.textContent = reveal ? 'Hide' : 'Show';
    togglePassword.setAttribute('aria-label', reveal ? 'Hide password' : 'Show password');
  });

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    var password = passwordInput.value;

    if (!linkKey) {
      setStatus('Open the private link sent to you by ByBens first.', 'error');
      return;
    }
    if (!password) {
      setStatus('Enter your password.', 'error');
      return;
    }

    unlockButton.disabled = true;
    unlockButton.textContent = 'Unlocking...';
    setStatus('');

    try {
      var res = await fetch('/api/config?wholesale=unlock', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: linkKey, password: password }),
      });

      if (!res.ok) {
        setStatus('Invalid link or password. Please try again.', 'error');
        return;
      }

      passwordInput.value = '';
      var result = await loadCatalog();
      if (!result.ok) {
        setStatus('Unlocked, but the catalogue could not be loaded. Please refresh.', 'error');
      }
    } catch (_) {
      setStatus('Connection error. Please try again.', 'error');
    } finally {
      unlockButton.disabled = false;
      unlockButton.textContent = 'Unlock catalogue';
    }
  });

  (async function init() {
    var result = await loadCatalog();
    if (result.ok) return;
    showLock();
    if (result.status === 0 || result.status >= 500) {
      setStatus('The catalogue is temporarily unavailable. Please try again later.', 'error');
    }
  }());
})();
