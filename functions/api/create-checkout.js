// functions/api/create-checkout.js
export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    const body = await request.json();
    const { item_id, customer_name, customer_email, customer_phone } = body;

    // 1. Katalog harga di sisi server
    // product_type: 'service' (jasa) | 'instant' (produk digital langsung unduh)
    const catalog = {
      // Promo Artist (Jasa)
      "promo-artist": { name: "Promo Artist - Landing Page", amount: 75000, product_type: "service" },

      // Pendidikan (Jasa)
      "edufreez": { name: "Paket EduFreez", amount: 675000, product_type: "service" },
      "edustarz": { name: "Paket EduStarz", amount: 1125000, product_type: "service" },
      "eduproz":  { name: "Paket EduProz", amount: 1875000, product_type: "service" },
      "edubyonz": { name: "Paket EduByonz", amount: 3375000, product_type: "service" },

      // Bisnis (Jasa)
      "bisfreez": { name: "Paket BisFreez", amount: 675000, product_type: "service" },
      "bisstarz": { name: "Paket BisStarz", amount: 1125000, product_type: "service" },
      "bisproz":  { name: "Paket BisProz", amount: 1875000, product_type: "service" },
      "bisbyonz": { name: "Paket BisByonz", amount: 3375000, product_type: "service" },

      // Pribadi (Jasa)
      "perfreez": { name: "Paket PerFreez", amount: 375000, product_type: "service" },
      "perstarz": { name: "Paket PerStarz", amount: 675000, product_type: "service" },
      "perproz":  { name: "Paket PerProz", amount: 1125000, product_type: "service" },
      "perbyonz": { name: "Paket PerByonz", amount: 1875000, product_type: "service" },

      // UMKM (Jasa)
      "umkfreez": { name: "Paket UmkFreez", amount: 450000, product_type: "service" },
      "umkstarz": { name: "Paket UmkStarz", amount: 750000, product_type: "service" },
      "umkproz":  { name: "Paket UmkProz", amount: 1350000, product_type: "service" },
      "umkbyonz": { name: "Paket UmkByonz", amount: 2250000, product_type: "service" },

      // CONTOH PRODUK INSTAN (silakan sesuaikan nanti)
      "template-cv": {
        name: "Template CV PDF Premium",
        amount: 25000,
        product_type: "instant",
        delivery_url: "https://gunsin-creativa.pages.dev/produk/template-cv.pdf"
      }
    };

    const item = catalog[item_id];
    if (!item) {
      return jsonResponse({ error: "Layanan tidak ditemukan" }, 400);
    }

    if (!customer_name || !customer_email || !customer_phone) {
      return jsonResponse(
        { error: "Nama, email, dan nomor WhatsApp wajib diisi" },
        400
      );
    }

    const normalizedPhone = normalizePhone(customer_phone);
    if (!normalizedPhone) {
      return jsonResponse(
        { error: "Format nomor WhatsApp tidak valid (contoh: 081234567890)" },
        400
      );
    }

    const orderId = crypto.randomUUID();
    const idempotencyKey = await deriveIdempotencyKey(
      env.IDEMPOTENCY_SECRET,
      orderId
    );

    // 2. Simpan order ke D1
    await env.DB.prepare(
      `INSERT INTO orders (
         id, item_id, amount, status, product_type, progress_stage,
         customer_name, customer_email, customer_phone,
         delivery_url, updated_at
       ) VALUES (?, ?, ?, 'pending', ?, 'waiting_payment', ?, ?, ?, ?, CURRENT_TIMESTAMP)`
    )
      .bind(
        orderId,
        item_id,
        item.amount,
        item.product_type || "service",
        customer_name,
        customer_email,
        normalizedPhone,
        item.delivery_url || null
      )
      .run();

    // 3. Panggil API Fintar
    const siteUrl = env.PUBLIC_SITE_URL || "https://gunsin-creativa.pages.dev";

    const fintarRes = await fetch("https://api.fintar.id/v1/transactions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${env.FINTAR_API_KEY}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey
      },
      body: JSON.stringify({
        external_id: orderId,
        order_items: [
          {
            name: item.name,
            price: item.amount,
            quantity: 1
          }
        ],
        customer: {
          name: customer_name,
          email: customer_email,
          phone: normalizedPhone
        },
        return_url: `${siteUrl}/terima-kasih.html`
      })
    });

    if (!fintarRes.ok) {
      const errText = await fintarRes.text();
      return jsonResponse(
        { error: "Gagal membuat transaksi ke Fintar", detail: errText },
        502
      );
    }

    const fintarData = await fintarRes.json();
    const fintarPaymentId = fintarData.id || null;
    if (!fintarPaymentId) {
      return jsonResponse(
        { error: "Respons Fintar tidak menyertakan id transaksi", detail: fintarData },
        502
      );
    }

    await env.DB.prepare(
      `UPDATE orders SET fintar_payment_id = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`
    )
      .bind(fintarPaymentId, orderId)
      .run();

    const checkoutUrl = fintarData.checkout_url || null;
    if (!checkoutUrl) {
      return jsonResponse(
        { error: "Respons Fintar tidak menyertakan checkout_url", detail: fintarData },
        502
      );
    }

    return jsonResponse({
      order_id: orderId,
      fintar_payment_id: fintarPaymentId,
      checkout_url: checkoutUrl
    });
  } catch (err) {
    return jsonResponse(
      { error: err.message || "Terjadi kesalahan server" },
      500
    );
  }
}

function normalizePhone(raw) {
  if (!raw) return null;
  let digits = String(raw).replace(/\D/g, "");
  if (digits.startsWith("0")) {
    digits = "62" + digits.slice(1);
  } else if (digits.startsWith("8")) {
    digits = "62" + digits;
  }
  if (!digits.startsWith("62") || digits.length < 10 || digits.length > 15) {
    return null;
  }
  return digits;
}

async function deriveIdempotencyKey(secret, orderId) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const buf = await crypto.subtle.sign("HMAC", key, encoder.encode(orderId));
  return [...new Uint8Array(buf)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}