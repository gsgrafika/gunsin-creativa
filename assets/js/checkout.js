// assets/js/checkout.js
(function () {
    if (window.__gunsinCheckoutLoaded) return;
    window.__gunsinCheckoutLoaded = true;

    const PACKAGE_MAP = {
        'EduFreez': 'edufreez',
        'EduStarz': 'edustarz',
        'EduProz': 'eduproz',
        'EduByonz': 'edubyonz',
        'BisFreez': 'bisfreez',
        'BisStarz': 'bisstarz',
        'BisProz': 'bisproz',
        'BisByonz': 'bisbyonz',
        'PerFreez': 'perfreez',
        'PerStarz': 'perstarz',
        'PerProz': 'perproz',
        'PerByonz': 'perbyonz',
        'UmkFreez': 'umkfreez',
        'UmkStarz': 'umkstarz',
        'UmkProz': 'umkproz',
        'UmkByonz': 'umkbyonz'
    };

    // 1. Inject CSS modal
    const style = document.createElement('style');
    style.textContent = `
        html.modal-open, body.modal-open {
            overflow: hidden !important;
            height: 100%;
            overscroll-behavior: none;
        }
        .checkout-modal-overlay {
            position: fixed;
            inset: 0;
            z-index: 9999;
            display: flex;
            align-items: center;
            justify-content: center;
            padding: var(--space-md, 1rem);
            background: rgba(5, 5, 15, 0.72);
            backdrop-filter: blur(6px);
            -webkit-backdrop-filter: blur(6px);
            opacity: 0;
            visibility: hidden;
            transition: opacity 200ms ease, visibility 200ms ease;
            overscroll-behavior: contain;
            touch-action: none;
        }
        .checkout-modal-overlay.open {
            opacity: 1;
            visibility: visible;
        }
        .checkout-modal {
            width: 100%;
            max-width: 460px;
            max-height: 90vh;
            overflow-y: auto;
            overscroll-behavior: contain;
            touch-action: pan-y;
            background: var(--bg-elevated, #1e1e3f);
            border: 1px solid var(--border-color, #2a2a52);
            border-radius: var(--radius-xl, 1rem);
            box-shadow: var(--shadow-lg, 0 10px 30px rgba(0,0,0,0.5));
            padding: var(--space-xl, 2rem);
            transform: translateY(12px) scale(0.98);
            transition: transform 220ms ease;
            color: var(--text-primary, #f1f5f9);
            font-family: var(--font-sans, system-ui, sans-serif);
        }
        .checkout-modal-overlay.open .checkout-modal {
            transform: translateY(0) scale(1);
        }
        .checkout-modal-header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: var(--space-md, 1rem);
            margin-bottom: var(--space-lg, 1.5rem);
        }
        .checkout-modal-title {
            font-family: var(--font-display, system-ui, sans-serif);
            font-size: 1.25rem;
            font-weight: 800;
            margin: 0 0 4px;
            color: var(--text-primary, #f1f5f9);
        }
        .checkout-modal-pkg {
            font-size: 0.88rem;
            color: var(--text-secondary, #94a3b8);
            margin: 0;
        }
        .checkout-modal-price {
            font-weight: 800;
            color: var(--accent-secondary, #a3e635);
            font-size: 1rem;
            margin-top: 4px;
        }
        .checkout-modal-close {
            background: var(--bg-secondary, #14142b);
            border: 1px solid var(--border-color, #2a2a52);
            color: var(--text-secondary, #94a3b8);
            width: 34px;
            height: 34px;
            border-radius: var(--radius-full, 9999px);
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            font-size: 1.1rem;
            line-height: 1;
            transition: all 150ms ease;
        }
        .checkout-modal-close:hover {
            background: var(--bg-hover, #2a2a52);
            color: var(--text-primary, #f1f5f9);
        }
        .checkout-field {
            display: flex;
            flex-direction: column;
            gap: 6px;
            margin-bottom: var(--space-md, 1rem);
        }
        .checkout-field label {
            font-size: 0.85rem;
            font-weight: 600;
            color: var(--text-secondary, #94a3b8);
        }
        .checkout-field input {
            width: 100%;
            padding: 0.75rem 0.9rem;
            border-radius: var(--radius-md, 0.5rem);
            border: 1px solid var(--border-color, #2a2a52);
            background: var(--bg-secondary, #14142b);
            color: var(--text-primary, #f1f5f9);
            font-family: inherit;
            font-size: 0.95rem;
            outline: none;
            transition: border-color 150ms ease, box-shadow 150ms ease;
            box-sizing: border-box;
        }
        .checkout-field input::placeholder { color: var(--text-muted, #64748b); }
        .checkout-field input:focus {
            border-color: var(--accent-primary, #7c3aed);
            box-shadow: 0 0 0 3px rgba(124, 58, 237, 0.25);
        }
        .checkout-error {
            display: none;
            margin-bottom: var(--space-md, 1rem);
            padding: 0.65rem 0.85rem;
            border-radius: var(--radius-md, 0.5rem);
            background: rgba(239, 68, 68, 0.15);
            border: 1px solid rgba(239, 68, 68, 0.35);
            color: var(--danger, #ef4444);
            font-size: 0.85rem;
            line-height: 1.4;
        }
        .checkout-error.show { display: block; }
        .checkout-modal-actions {
            display: flex;
            flex-direction: column;
            gap: var(--space-sm, 0.5rem);
            margin-top: var(--space-lg, 1.5rem);
        }
        .checkout-modal-actions .btn { width: 100%; }
        .checkout-secure-note {
            text-align: center;
            font-size: 0.78rem;
            color: var(--text-muted, #64748b);
            margin-top: var(--space-sm, 0.5rem);
        }
    `;
    document.head.appendChild(style);

    // 2. Inject Modal HTML
    const overlay = document.createElement('div');
    overlay.className = 'checkout-modal-overlay';
    overlay.id = 'checkoutModalOverlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.innerHTML = `
        <div class="checkout-modal">
            <div class="checkout-modal-header">
                <div>
                    <h3 class="checkout-modal-title" id="checkoutModalTitle">Data Pembeli</h3>
                    <p class="checkout-modal-pkg" id="checkoutModalPkg">Paket</p>
                    <div class="checkout-modal-price" id="checkoutModalPrice"></div>
                </div>
                <button type="button" class="checkout-modal-close" id="checkoutModalClose" aria-label="Tutup">&times;</button>
            </div>
            <form id="checkoutForm" novalidate>
                <div class="checkout-field">
                    <label for="checkoutName">Nama Lengkap</label>
                    <input type="text" id="checkoutName" name="name" placeholder="Nama Anda" required autocomplete="name">
                </div>
                <div class="checkout-field">
                    <label for="checkoutEmail">Email Aktif</label>
                    <input type="email" id="checkoutEmail" name="email" placeholder="nama@email.com" required autocomplete="email">
                </div>
                <div class="checkout-field">
                    <label for="checkoutPhone">Nomor WhatsApp Aktif</label>
                    <input type="tel" id="checkoutPhone" name="phone" placeholder="081234567890" required autocomplete="tel">
                </div>
                <div class="checkout-error" id="checkoutError"></div>
                <div class="checkout-modal-actions">
                    <button type="submit" class="btn btn-primary btn-lg" id="checkoutSubmitBtn">
                        Lanjut ke Pembayaran →
                    </button>
                </div>
                <p class="checkout-secure-note">Pembayaran aman diproses melalui Fintar</p>
            </form>
        </div>
    `;

    function mountModal() {
        if (!document.getElementById('checkoutModalOverlay')) {
            document.body.appendChild(overlay);
        }
    }
    if (document.body) mountModal();
    else document.addEventListener('DOMContentLoaded', mountModal);

    const closeBtn  = overlay.querySelector('#checkoutModalClose');
    const form      = overlay.querySelector('#checkoutForm');
    const nameInput = overlay.querySelector('#checkoutName');
    const mailInput = overlay.querySelector('#checkoutEmail');
    const phoneInput= overlay.querySelector('#checkoutPhone');
    const errorBox  = overlay.querySelector('#checkoutError');
    const submitBtn = overlay.querySelector('#checkoutSubmitBtn');
    const pkgEl     = overlay.querySelector('#checkoutModalPkg');
    const priceEl   = overlay.querySelector('#checkoutModalPrice');

    let currentItemId = null;

    function openModal(itemId, pkgName, priceText) {
        mountModal();
        currentItemId = itemId;
        pkgEl.textContent = pkgName || 'Paket';
        priceEl.textContent = priceText || '';
        errorBox.textContent = '';
        errorBox.classList.remove('show');
        overlay.classList.add('open');
        document.documentElement.classList.add('modal-open');
        document.body.classList.add('modal-open');
        setTimeout(() => nameInput.focus(), 150);
    }

    function closeModal() {
        overlay.classList.remove('open');
        document.documentElement.classList.remove('modal-open');
        document.body.classList.remove('modal-open');
    }

    closeBtn.addEventListener('click', closeModal);
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) closeModal();
    });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && overlay.classList.contains('open')) closeModal();
    });
    overlay.addEventListener('wheel', (e) => {
        if (e.target === overlay) e.preventDefault();
    }, { passive: false });
    overlay.addEventListener('touchmove', (e) => {
        if (e.target === overlay) e.preventDefault();
    }, { passive: false });

    // 3. Bind tombol universal [data-checkout-product]
    function bindUniversalButtons() {
        document.querySelectorAll('[data-checkout-product]').forEach(btn => {
            if (btn.dataset.checkoutBound === '1') return;
            btn.dataset.checkoutBound = '1';
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                const id = btn.getAttribute('data-checkout-product');
                const name = btn.getAttribute('data-product-name') || '';
                const price = btn.getAttribute('data-product-price') || '';
                openModal(id, name, price);
            });
        });
    }

    // Delegasi klik untuk tombol produk yang dirender dinamis
    document.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-checkout-product]');
        if (!btn) return;
        e.preventDefault();
        const id = btn.getAttribute('data-checkout-product');
        const name = btn.getAttribute('data-product-name') || '';
        const price = btn.getAttribute('data-product-price') || '';
        openModal(id, name, price);
    });

    // 4. Fallback otomatis untuk web-develop.html lama
    function bindLegacyCards() {
        document.querySelectorAll('.pricing-card').forEach(card => {
            const nameEl = card.querySelector('.pricing-name');
            const btn = card.querySelector('.btn-block, .pricing-card a.btn');
            if (!nameEl || !btn) return;
            if (btn.dataset.checkoutBound === '1') return;

            const pkgName = nameEl.textContent.trim();
            const itemId = PACKAGE_MAP[pkgName];
            if (!itemId) return;

            const priceValueEl = card.querySelector('.price-value');
            const priceText = priceValueEl ? 'Rp ' + priceValueEl.textContent.trim() : '';

            btn.dataset.checkoutBound = '1';
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                openModal(itemId, pkgName, priceText);
            });
        });

        const artistBtn = document.querySelector('#artist .edustarz-cta a.btn-primary');
        if (artistBtn && artistBtn.dataset.checkoutBound !== '1') {
            artistBtn.dataset.checkoutBound = '1';
            artistBtn.addEventListener('click', (e) => {
                e.preventDefault();
                openModal('promo-artist', 'Promo Artist - Landing Page', 'Rp 75.000');
            });
        }
    }

    function bindAll() {
        bindUniversalButtons();
        bindLegacyCards();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindAll);
    } else {
        bindAll();
    }

    // 5. Submit form ke backend
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        errorBox.classList.remove('show');

        const customer_name  = nameInput.value.trim();
        const customer_email = mailInput.value.trim();
        const customer_phone = phoneInput.value.trim();

        if (!customer_name || !customer_email || !customer_phone) {
            errorBox.textContent = 'Mohon lengkapi nama, email, dan nomor WhatsApp aktif.';
            errorBox.classList.add('show');
            return;
        }

        if (!currentItemId) {
            errorBox.textContent = 'Paket belum dipilih.';
            errorBox.classList.add('show');
            return;
        }

        submitBtn.disabled = true;
        submitBtn.textContent = 'Memproses…';

        try {
            const res = await fetch('/api/create-checkout', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    item_id: currentItemId,
                    customer_name,
                    customer_email,
                    customer_phone
                })
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || data.detail || 'Gagal membuat transaksi');
            }

            if (!data.checkout_url) {
                throw new Error('Link pembayaran tidak tersedia');
            }

            window.location.href = data.checkout_url;
        } catch (err) {
            errorBox.textContent = err.message || 'Terjadi kesalahan, coba lagi.';
            errorBox.classList.add('show');
            submitBtn.disabled = false;
            submitBtn.textContent = 'Lanjut ke Pembayaran →';
        }
        document.addEventListener('gunsin:open-checkout', (e) => {
        const { id, name, price } = e.detail || {};
        if (id) openModal(id, name, price);
    });

    // Ekspos API global agar bisa dipanggil dari halaman lain (misal detail produk di toko.html)
    window.GunsinCheckout = {
        open: openModal,
        close: closeModal
    };
    });
})();