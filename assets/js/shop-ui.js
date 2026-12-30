/* ============================================================
   SHOP UI — Header, Drawer Kiri, Google Login Persisten,
   Theme Toggle, Logout, Wishlist & Cart Scoped per Akun
   ============================================================ */
(function () {
    if (window.__gunsinShopUiLoaded) return;
    window.__gunsinShopUiLoaded = true;

    const GOOGLE_CLIENT_ID = "458748269745-h4k7m6a8v9c3p2q1r0s5t6u7v8w9x0y1.apps.googleusercontent.com";

    const KEYS = {
        theme: "gunsin-theme",
        wishlist: "gunsin_wishlist",
        cart: "gunsin_cart",
        user: "gunsin_google_user",
        credential: "gunsin_google_credential"
    };

    const MAX_WISHLIST = 10;
    const MAX_CART_QTY = 10;

    // Bersihkan sekali data legacy unscoped agar tidak menampilkan sisa uji coba
    try {
        localStorage.removeItem("gunsin_orders");
        localStorage.removeItem("gunsin_cart");
        localStorage.removeItem("gunsin_wishlist");
    } catch (e) {}

    let googleUser = readJSON(KEYS.user, null);
    let googleCredential = null;
    let pendingAction = null;
    let gisInitialized = false;

    function decodeJwtPayload(token) {
        try {
            const part = token.split(".")[1];
            if (!part) return null;
            let b64 = part.replace(/-/g, "+").replace(/_/g, "/");
            while (b64.length % 4) b64 += "=";
            const json = decodeURIComponent(escape(atob(b64)));
            return JSON.parse(json);
        } catch (e) {
            return null;
        }
    }

    // Pulihkan token dari localStorage saat halaman dibuka
    try {
        const savedCred = localStorage.getItem(KEYS.credential);
        if (savedCred) {
            const payload = decodeJwtPayload(savedCred);
            if (payload && (!payload.exp || payload.exp * 1000 > Date.now() + 10000)) {
                googleCredential = savedCred;
            } else {
                localStorage.removeItem(KEYS.credential);
            }
        }
    } catch (e) {}

    function readJSON(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            if (!raw) return fallback;
            return JSON.parse(raw);
        } catch (e) {
            return fallback;
        }
    }

    function writeJSON(key, val) {
        try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
    }

    function escapeHtml(str) {
        return String(str || "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    function formatRupiah(num) {
        return new Intl.NumberFormat("id-ID", {
            style: "currency",
            currency: "IDR",
            maximumFractionDigits: 0
        }).format(Number(num) || 0);
    }

    function showToast(msg) {
        let el = document.getElementById("shopUiToast");
        if (!el) {
            el = document.createElement("div");
            el.id = "shopUiToast";
            el.className = "shop-ui-toast";
            document.body.appendChild(el);
        }
        el.textContent = msg;
        el.classList.add("show");
        clearTimeout(el.__timer);
        el.__timer = setTimeout(() => el.classList.remove("show"), 2400);
    }

    function getUser() {
        return (googleUser && googleUser.email) ? googleUser : null;
    }

    function getScopedKey(base) {
        const u = getUser();
        if (!u || !u.email) return null;
        return base + "__" + u.email.trim().toLowerCase();
    }

    function readScopedJSON(base, fallback) {
        const k = getScopedKey(base);
        if (!k) return fallback;
        return readJSON(k, fallback);
    }

    function writeScopedJSON(base, val) {
        const k = getScopedKey(base);
        if (!k) return;
        writeJSON(k, val);
    }

    function setUser(user) {
        googleUser = user || null;
        if (googleUser) writeJSON(KEYS.user, googleUser);
        else { try { localStorage.removeItem(KEYS.user); } catch (e) {} }
        renderUserBlock();
        syncDrawerFooter();
        updateCartDot();
        renderDrawerLists();
        document.dispatchEvent(new CustomEvent("gunsin:user-updated", { detail: googleUser }));
    }

    function logoutUser() {
        googleCredential = null;
        pendingAction = null;
        try { localStorage.removeItem(KEYS.credential); } catch (e) {}
        try {
            if (window.google && google.accounts && google.accounts.id) {
                google.accounts.id.disableAutoSelect();
            }
        } catch (e) {}
        setUser(null);
        showToast("Berhasil keluar");
    }

    function ensureGoogleScript() {
        if (window.google && window.google.accounts && window.google.accounts.id) {
            return Promise.resolve();
        }
        return new Promise((resolve) => {
            let s = document.getElementById("gis-script");
            if (!s) {
                s = document.createElement("script");
                s.id = "gis-script";
                s.src = "https://accounts.google.com/gsi/client";
                s.async = true;
                s.defer = true;
                document.head.appendChild(s);
            }
            const started = Date.now();
            const timer = setInterval(() => {
                if (window.google && window.google.accounts && window.google.accounts.id) {
                    clearInterval(timer);
                    resolve();
                } else if (Date.now() - started > 6000) {
                    clearInterval(timer);
                    resolve();
                }
            }, 150);
        });
    }

    function initGoogleOnce() {
        if (gisInitialized) return true;
        if (!window.google || !google.accounts || !google.accounts.id) return false;
        if (!GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID.includes("GANTI_DENGAN")) return false;
        try {
            google.accounts.id.initialize({
                client_id: GOOGLE_CLIENT_ID,
                callback: handleGoogleCredential,
                auto_select: false,
                cancel_on_tap_outside: true
            });
            gisInitialized = true;
            return true;
        } catch (e) {
            return false;
        }
    }

    function renderGoogleButtonInto(container, size) {
        if (!container) return;
        ensureGoogleScript().then(() => {
            if (!initGoogleOnce()) {
                container.innerHTML = '<span class="shop-mini-empty">Client ID Google belum diatur.</span>';
                return;
            }
            container.innerHTML = "";
            const btnWrap = document.createElement("div");
            container.appendChild(btnWrap);
            try {
                google.accounts.id.renderButton(btnWrap, {
                    theme: document.documentElement.getAttribute("data-theme") === "dark" ? "filled_black" : "outline",
                    size: size || "medium",
                    shape: "pill",
                    text: "signin_with",
                    locale: "id"
                });
            } catch (e) {
                container.innerHTML = '<span class="shop-mini-empty">Gagal memuat tombol Google.</span>';
            }
        });
    }

    function handleGoogleCredential(response) {
        if (!response || !response.credential) return;
        googleCredential = response.credential;
        try { localStorage.setItem(KEYS.credential, response.credential); } catch (e) {}

        const payload = decodeJwtPayload(response.credential) || {};
        const user = {
            email: payload.email || "",
            name: payload.name || "",
            picture: payload.picture || ""
        };

        setUser(user);
        showToast("Berhasil login dengan Google");

        closeLoginPrompt();
        if (typeof pendingAction === "function") {
            const fn = pendingAction;
            pendingAction = null;
            setTimeout(() => { try { fn(); } catch (e) {} }, 120);
        }

        document.dispatchEvent(
            new CustomEvent("gunsin:google-credential", {
                detail: { credential: response.credential, user }
            })
        );
    }

    function requireLogin(message, action) {
        if (getUser()) return action();
        pendingAction = action;
        openLoginPrompt(message || "Silakan masuk dengan Google terlebih dahulu untuk melanjutkan.");
        return false;
    }

    function injectLoginPromptModal() {
        if (document.getElementById("shopLoginPromptOverlay")) return;
        const el = document.createElement("div");
        el.className = "shop-login-modal-overlay";
        el.id = "shopLoginPromptOverlay";
        el.innerHTML = `
            <div class="shop-login-modal">
                <button type="button" class="shop-login-modal-close" id="shopPromptCloseBtn" aria-label="Tutup">&times;</button>
                <div class="shop-login-modal-icon">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                </div>
                <h3>Masuk Diperlukan</h3>
                <p id="shopPromptMessage">Silakan masuk dengan Google terlebih dahulu.</p>
                <div class="shop-login-modal-btn" id="shopPromptGoogleBtn"></div>
                <button type="button" class="shop-login-cancel-btn" id="shopPromptCancelBtn">Nanti Saja</button>
            </div>
        `;
        document.body.appendChild(el);
        el.addEventListener("click", (e) => {
            if (e.target === el) { pendingAction = null; closeLoginPrompt(); }
        });
        el.querySelector("#shopPromptCloseBtn").addEventListener("click", () => { pendingAction = null; closeLoginPrompt(); });
        el.querySelector("#shopPromptCancelBtn").addEventListener("click", () => { pendingAction = null; closeLoginPrompt(); });
    }

    function openLoginPrompt(message) {
        injectLoginPromptModal();
        const overlay = document.getElementById("shopLoginPromptOverlay");
        const msgEl = document.getElementById("shopPromptMessage");
        const btnWrap = document.getElementById("shopPromptGoogleBtn");
        if (msgEl) msgEl.textContent = message;
        if (overlay) {
            overlay.classList.add("open");
            document.documentElement.classList.add("modal-open");
            document.body.classList.add("modal-open");
        }
        renderGoogleButtonInto(btnWrap, "large");
    }

    function closeLoginPrompt() {
        const overlay = document.getElementById("shopLoginPromptOverlay");
        if (overlay) {
            overlay.classList.remove("open");
            if (!document.getElementById("shopDrawer")?.classList.contains("open")) {
                document.documentElement.classList.remove("modal-open");
                document.body.classList.remove("modal-open");
            }
        }
    }

    // Wishlist
    function getWishlist() {
        if (!getUser()) return [];
        const list = readScopedJSON(KEYS.wishlist, []);
        return Array.isArray(list) ? list.slice(0, MAX_WISHLIST) : [];
    }

    function isWishlisted(id) {
        return getWishlist().includes(id);
    }

    function toggleWishlist(id, meta) {
        if (!id) return false;
        if (!getUser()) {
            requireLogin("Masuk dengan Google untuk menyimpan produk ke daftar Produk Disukai.", () => {
                toggleWishlist(id, meta);
                document.dispatchEvent(new CustomEvent("gunsin:wishlist-updated", { detail: { id } }));
            });
            return false;
        }
        let list = getWishlist();
        const idx = list.indexOf(id);
        let added = false;
        if (idx === -1) {
            if (list.length >= MAX_WISHLIST) {
                showToast(`Maksimal ${MAX_WISHLIST} produk disukai`);
                return false;
            }
            list.push(id);
            added = true;
            if (meta) saveProductMeta(id, meta);
            showToast("Ditambahkan ke produk disukai");
        } else {
            list.splice(idx, 1);
            showToast("Dihapus dari produk disukai");
        }
        writeScopedJSON(KEYS.wishlist, list);
        document.dispatchEvent(new CustomEvent("gunsin:wishlist-updated", { detail: { id, added, list } }));
        renderDrawerLists();
        syncAllFavoriteButtons();
        return added;
    }

    function saveProductMeta(id, meta) {
        const cache = readJSON("gunsin_product_meta", {});
        cache[id] = {
            id,
            name: meta.name || id,
            price: meta.price || 0,
            image_url: meta.image_url || ""
        };
        writeJSON("gunsin_product_meta", cache);
    }

    function getProductMeta(id) {
        const cache = readJSON("gunsin_product_meta", {});
        return cache[id] || { id, name: id, price: 0, image_url: "" };
    }

    // Cart
    function getCart() {
        if (!getUser()) return [];
        const list = readScopedJSON(KEYS.cart, []);
        return Array.isArray(list) ? list : [];
    }

    function getCartTotalQty() {
        return getCart().reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);
    }

    function saveCart(list) {
        if (getUser()) writeScopedJSON(KEYS.cart, list);
        updateCartDot();
        renderDrawerLists();
        document.dispatchEvent(new CustomEvent("gunsin:cart-updated", { detail: { cart: getUser() ? list : [] } }));
    }

    function addToCart(product, qty) {
        if (!product || !product.id) return false;
        if (!getUser()) {
            requireLogin("Masuk dengan Google untuk menambahkan produk ke keranjang.", () => {
                addToCart(product, qty);
            });
            return false;
        }
        const addQty = Math.max(1, Math.floor(Number(qty) || 1));
        let cart = getCart();
        const existing = cart.find((x) => x.id === product.id);
        const currentTotal = getCartTotalQty();
        if (currentTotal + addQty > MAX_CART_QTY) {
            showToast(`Maksimal ${MAX_CART_QTY} item di keranjang`);
            return false;
        }
        if (existing) {
            existing.quantity += addQty;
        } else {
            cart.push({
                id: product.id,
                name: product.name || product.id,
                price: Number(product.price) || 0,
                image_url: product.image_url || "",
                quantity: addQty
            });
        }
        saveProductMeta(product.id, {
            name: product.name,
            price: product.price,
            image_url: product.image_url
        });
        saveCart(cart);
        showToast("Masuk ke keranjang");
        return true;
    }

    function removeFromCart(id) {
        const cart = getCart().filter((x) => x.id !== id);
        saveCart(cart);
    }

    function clearCart() {
        saveCart([]);
    }

    // Theme
    function applyTheme(theme) {
        const t = theme === "light" ? "light" : "dark";
        document.documentElement.setAttribute("data-theme", t);
        try { localStorage.setItem(KEYS.theme, t); } catch (e) {}
        syncThemeUI();
        document.dispatchEvent(new CustomEvent("gunsin:theme-updated", { detail: t }));
    }

    function toggleTheme() {
        const cur = document.documentElement.getAttribute("data-theme") || "dark";
        applyTheme(cur === "dark" ? "light" : "dark");
    }

    function syncThemeUI() {
        const cur = document.documentElement.getAttribute("data-theme") || "dark";
        const sw = document.getElementById("drawerThemeSwitch");
        if (sw) sw.checked = cur === "dark";
        const lbl = document.getElementById("drawerThemeLabel");
        if (lbl) lbl.textContent = cur === "dark" ? "Mode Gelap" : "Mode Terang";
    }

    function renderUserBlock() {
        const area = document.getElementById("shopUserArea");
        if (!area) return;
        if (googleUser && googleUser.email) {
            area.innerHTML = `
                <div class="shop-user-box">
                    ${googleUser.picture ? `<img src="${escapeHtml(googleUser.picture)}" alt="">` : ""}
                    <div class="shop-user-info">
                        <strong>${escapeHtml(googleUser.name || "Pengguna")}</strong>
                        <span>${escapeHtml(googleUser.email)}</span>
                    </div>
                </div>
            `;
        } else {
            area.innerHTML = `<div class="shop-drawer-login-btn" id="shopGoogleBtn"></div>`;
            renderGoogleButtonInto(document.getElementById("shopGoogleBtn"), "medium");
        }
    }

    function syncDrawerFooter() {
        const logoutBtn = document.getElementById("drawerLogoutBtn");
        if (!logoutBtn) return;
        logoutBtn.hidden = !getUser();
    }

    function updateCartDot() {
        const dot = document.getElementById("shopCartDot");
        if (!dot) return;
        const count = getCartTotalQty();
        if (count > 0) {
            dot.textContent = String(Math.min(count, MAX_CART_QTY));
            dot.hidden = false;
        } else {
            dot.hidden = true;
        }
    }

    function renderDrawerLists() {
        const wishlistEl = document.getElementById("drawerWishlistList");
        const wishLabel = document.getElementById("wishlistCountLabel");
        const cartEl = document.getElementById("drawerCartList");
        const cartLabel = document.getElementById("cartCountLabel");
        const cartFooter = document.getElementById("drawerCartFooter");
        const cartTotalEl = document.getElementById("drawerCartTotal");
        if (!wishlistEl || !cartEl) return;

        const wish = getWishlist();
        const cart = getCart();
        wishLabel.textContent = `${wish.length}/${MAX_WISHLIST}`;
        const totalQty = getCartTotalQty();
        cartLabel.textContent = `${totalQty}/${MAX_CART_QTY}`;

        if (!wish.length) {
            wishlistEl.innerHTML = `<div class="shop-mini-empty">${getUser() ? "Belum ada produk disukai." : "Masuk dengan Google untuk melihat produk disukai."}</div>`;
        } else {
            wishlistEl.innerHTML = wish.map((id) => {
                const meta = getProductMeta(id);
                const img = meta.image_url ? `<img class="shop-mini-thumb" src="${escapeHtml(meta.image_url)}" alt="">` : `<div class="shop-mini-thumb"></div>`;
                return `
                    <div class="shop-mini-item">
                        ${img}
                        <div class="shop-mini-info">
                            <strong>${escapeHtml(meta.name)}</strong>
                            <span>${formatRupiah(meta.price)}</span>
                        </div>
                        <button type="button" class="shop-mini-remove wishlist-remove-btn" data-id="${escapeHtml(id)}" title="Hapus">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                        </button>
                    </div>
                `;
            }).join("");
            wishlistEl.querySelectorAll(".wishlist-remove-btn").forEach((btn) => {
                btn.addEventListener("click", () => toggleWishlist(btn.dataset.id));
            });
        }

        if (!cart.length) {
            cartEl.innerHTML = `<div class="shop-mini-empty">${getUser() ? "Keranjang masih kosong." : "Masuk dengan Google untuk menggunakan keranjang."}</div>`;
            cartFooter.hidden = true;
        } else {
            let total = 0;
            cartEl.innerHTML = cart.map((it) => {
                const sub = (Number(it.price) || 0) * (Number(it.quantity) || 1);
                total += sub;
                const img = it.image_url ? `<img class="shop-mini-thumb" src="${escapeHtml(it.image_url)}" alt="">` : `<div class="shop-mini-thumb"></div>`;
                return `
                    <div class="shop-mini-item">
                        ${img}
                        <div class="shop-mini-info">
                            <strong>${escapeHtml(it.name)}</strong>
                            <span>${it.quantity} x ${formatRupiah(it.price)} = ${formatRupiah(sub)}</span>
                        </div>
                        <button type="button" class="shop-mini-remove cart-remove-btn" data-id="${escapeHtml(it.id)}" title="Hapus">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                        </button>
                    </div>
                `;
            }).join("");
            cartFooter.hidden = false;
            cartTotalEl.textContent = formatRupiah(total);
            cartEl.querySelectorAll(".cart-remove-btn").forEach((btn) => {
                btn.addEventListener("click", () => {
                    removeFromCart(btn.dataset.id);
                    showToast("Dihapus dari keranjang");
                });
            });
        }
    }

    function syncAllFavoriteButtons() {
        const wish = getWishlist();
        document.querySelectorAll("[data-fav-id]").forEach((btn) => {
            const id = btn.getAttribute("data-fav-id");
            btn.classList.toggle("active", wish.includes(id));
        });
    }

    function openDrawer() {
        const ov = document.getElementById("shopDrawerOverlay");
        const dr = document.getElementById("shopDrawer");
        if (ov) ov.classList.add("open");
        if (dr) dr.classList.add("open");
        document.documentElement.classList.add("modal-open");
        document.body.classList.add("modal-open");
    }

    function closeDrawer() {
        const ov = document.getElementById("shopDrawerOverlay");
        const dr = document.getElementById("shopDrawer");
        if (ov) ov.classList.remove("open");
        if (dr) dr.classList.remove("open");
        const promptOpen = document.getElementById("shopLoginPromptOverlay")?.classList.contains("open");
        if (!promptOpen) {
            document.documentElement.classList.remove("modal-open");
            document.body.classList.remove("modal-open");
        }
    }

    function injectHeaderAndDrawer() {
        document.querySelectorAll(".store-topbar, .shop-topbar").forEach((el) => el.remove());

        const header = document.createElement("header");
        header.className = "shop-header";
        header.innerHTML = `
            <div class="shop-header-left">
                <button type="button" class="shop-hamburger" id="shopHamburgerBtn" aria-label="Buka Menu">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
                    </svg>
                </button>
                <a href="index.html" class="shop-brand">
                    <div class="shop-brand-logo">
                        <img class="shop-logo-light" src="assets/img/brand/logo-light.webp" alt="Gunsin Digital">
                        <img class="shop-logo-dark" src="assets/img/brand/logo-dark.webp" alt="Gunsin Digital">
                    </div>
                    <div class="shop-brand-text">
                        <strong>Gunsin Digital</strong>
                        <span>Toko Produk Digital</span>
                    </div>
                </a>
            </div>
            <div class="shop-header-actions">
                <button type="button" class="shop-icon-btn" id="shopHeaderSearchBtn" aria-label="Cari Produk" title="Cari Produk">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
                    </svg>
                </button>
                <button type="button" class="shop-icon-btn" id="shopUserBtn" aria-label="Akun & Menu" title="Akun & Menu">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>
                    </svg>
                </button>
                <a href="keranjang.html" class="shop-icon-btn" aria-label="Keranjang" title="Keranjang">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/>
                        <path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>
                    </svg>
                    <span class="shop-cart-dot" id="shopCartDot" hidden>0</span>
                </a>
            </div>
        `;

        const overlay = document.createElement("div");
        overlay.className = "shop-drawer-overlay";
        overlay.id = "shopDrawerOverlay";

        const drawer = document.createElement("aside");
        drawer.className = "shop-drawer";
        drawer.id = "shopDrawer";
        drawer.innerHTML = `
            <div class="shop-drawer-head">
                <div class="shop-drawer-head-title">
                    <img src="assets/img/brand/logo-dark.webp" alt="">
                    <strong>Gunsin Digital</strong>
                </div>
                <button type="button" class="shop-drawer-close" id="shopDrawerClose" aria-label="Tutup">&times;</button>
            </div>
            <div class="shop-drawer-body">
                <div class="shop-drawer-section">
                    <div class="shop-drawer-section-title">Akun Google</div>
                    <div id="shopUserArea"></div>
                </div>
                <div class="shop-drawer-section">
                    <div class="shop-menu-list">
                        <a href="index.html" class="shop-menu-row">
                            <span class="row-left"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M2 7h20"/></svg><span>Semua Produk</span></span>
                        </a>
                        <a href="keranjang.html" class="shop-menu-row">
                            <span class="row-left"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/></svg><span>Keranjang &amp; Checkout</span></span>
                        </a>
                        <a href="riwayat.html" class="shop-menu-row">
                            <span class="row-left"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg><span>Riwayat Pesanan</span></span>
                        </a>
                        <a href="https://gunsincreativa.my.id" class="shop-menu-row">
                            <span class="row-left"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg><span>Website Utama Gunsin</span></span>
                        </a>
                    </div>
                </div>
                <div class="shop-drawer-section">
                    <div class="shop-drawer-section-title"><span>Produk Disukai</span><span class="badge-count" id="wishlistCountLabel">0/10</span></div>
                    <div class="shop-mini-list" id="drawerWishlistList"></div>
                </div>
                <div class="shop-drawer-section">
                    <div class="shop-drawer-section-title"><span>Keranjang</span><span class="badge-count" id="cartCountLabel">0/10</span></div>
                    <div class="shop-mini-list" id="drawerCartList"></div>
                    <div class="shop-cart-footer" id="drawerCartFooter" hidden>
                        <div class="shop-cart-total-row"><span>Total</span><span id="drawerCartTotal">Rp 0</span></div>
                        <a href="keranjang.html" class="shop-cart-cta">Lihat Keranjang &amp; Checkout →</a>
                    </div>
                </div>
            </div>
            <div class="shop-drawer-footer">
                <div class="shop-theme-toggle-row">
                    <span class="row-left">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>
                        <span id="drawerThemeLabel">Mode Gelap</span>
                    </span>
                    <label class="shop-switch">
                        <input type="checkbox" id="drawerThemeSwitch">
                        <span class="shop-slider"></span>
                    </label>
                </div>
                <button type="button" class="shop-logout-row" id="drawerLogoutBtn" hidden>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
                    <span>Keluar dari Akun (Logout)</span>
                </button>
            </div>
        `;

        document.body.prepend(header);
        document.body.appendChild(overlay);
        document.body.appendChild(drawer);

        document.getElementById("shopHamburgerBtn").addEventListener("click", openDrawer);
        const shopUserBtnEl = document.getElementById("shopUserBtn");
        if (shopUserBtnEl) shopUserBtnEl.addEventListener("click", openDrawer);

        const shopHeaderSearchBtn = document.getElementById("shopHeaderSearchBtn");
        if (shopHeaderSearchBtn) {
            shopHeaderSearchBtn.addEventListener("click", () => {
                const sw = document.getElementById("searchWrap");
                if (sw) {
                    const willShow = sw.hidden;
                    sw.hidden = !willShow;
                    if (willShow) {
                        sw.scrollIntoView({ behavior: "smooth", block: "center" });
                        const inp = document.getElementById("storeSearch");
                        if (inp) setTimeout(() => inp.focus(), 160);
                    }
                } else {
                    window.location.href = "index.html?focusSearch=1";
                }
            });
        }

        document.getElementById("shopDrawerClose").addEventListener("click", closeDrawer);
        overlay.addEventListener("click", closeDrawer);
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape" && overlay.classList.contains("open")) closeDrawer();
        });

        const themeSwitch = document.getElementById("drawerThemeSwitch");
        if (themeSwitch) themeSwitch.addEventListener("change", () => applyTheme(themeSwitch.checked ? "dark" : "light"));

        const logoutBtn = document.getElementById("drawerLogoutBtn");
        if (logoutBtn) logoutBtn.addEventListener("click", logoutUser);

        syncThemeUI();
        updateCartDot();
        renderUserBlock();
        renderDrawerLists();
        syncDrawerFooter();

        ensureGoogleScript().then(() => {
            initGoogleOnce();
            renderUserBlock();
            if (googleUser && googleCredential) {
                document.dispatchEvent(
                    new CustomEvent("gunsin:google-credential", {
                        detail: { credential: googleCredential, user: googleUser }
                    })
                );
            }
        });
    }

    window.GunsinShop = {
        getWishlist,
        isWishlisted,
        toggleWishlist,
        getCart,
        getCartTotalQty,
        addToCart,
        removeFromCart,
        clearCart,
        saveCart,
        getUser,
        setUser,
        logoutUser,
        requireLogin,
        openLoginPrompt,
        closeLoginPrompt,
        getGoogleCredential: () => {
            if (googleCredential) return googleCredential;
            try {
                const saved = localStorage.getItem(KEYS.credential);
                if (saved) {
                    const payload = decodeJwtPayload(saved);
                    if (payload && (!payload.exp || payload.exp * 1000 > Date.now() + 10000)) {
                        googleCredential = saved;
                        return saved;
                    }
                }
            } catch (e) {}
            return null;
        },
        toggleTheme,
        applyTheme,
        openDrawer,
        closeDrawer,
        showToast,
        formatRupiah,
        saveProductMeta,
        refreshUI: () => {
            updateCartDot();
            renderDrawerLists();
            renderUserBlock();
            syncDrawerFooter();
        }
    };

    document.addEventListener("gunsin:cart-updated", () => {
        updateCartDot();
        renderDrawerLists();
    });
    document.addEventListener("gunsin:wishlist-updated", () => {
        renderDrawerLists();
        syncAllFavoriteButtons();
    });

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", injectHeaderAndDrawer);
    } else {
        injectHeaderAndDrawer();
    }
})();