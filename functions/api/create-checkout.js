// functions/api/create-checkout.js
const MAX_TOTAL_QTY = 10;

export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    const body = await request.json();
    const { item_id, items, customer_name, customer_email, customer_phone } = body;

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

    // Normalisasi input: bisa single item_id atau array items keranjang
    let requested = [];
    if (Array.isArray(items) && items.length) {
      requested = items.map((it) => ({
        id: String(it.id || it.item_id || "").trim(),
        quantity: Math.max(1, Math.floor(Number(it.quantity) || 1))
      }));
    } else if (item_id) {
      requested = [{ id: String(item_id).trim(), quantity: 1 }];
    }

    if (!requested.length) {
      return jsonResponse({ error: "Item pesanan kosong" }, 400);
    }

    // Gabungkan ID duplikat & cek batas maksimal 10 item total
    const mergedMap = new Map();
    let totalQty = 0;
    for (const r of requested) {
      if (!r.id) continue;
      const prev = mergedMap.get(r.id) || 0;
      const nextQty = prev + r.quantity;
      mergedMap.set(r.id, nextQty);
      totalQty += r.quantity;
    }

    if (!mergedMap.size) {
      return jsonResponse({ error: "Item pesanan tidak valid" }, 400);
    }

    if (totalQty > MAX_TOTAL_QTY) {
      return jsonResponse(
        { error: `Maksimal ${MAX_TOTAL_QTY} item per transaksi` },
        400
      );
    }

    // Ambil tiap produk dari D1 (harga selalu dari server)
    const resolvedItems = [];
    for (const [prodId, qty] of mergedMap.entries()) {
      const item = await env.DB.prepare(
        `SELECT id, name, price, product_type, file_key
         FROM products
         WHERE id = ? AND active = 1
         LIMIT 1`
      )
        .bind(prodId)
        .first();

      if (!item) {
        return jsonResponse(
          { error: `Produk '${prodId}' tidak ditemukan atau sudah nonaktif` },
          404
        );
      }

      resolvedItems.push({
        id: item.id,
        name: item.name,
        price: Number(item.price),
        quantity: qty,
        product_type: item.product_type || "service",
        file_key: item.file_key || null
      });
    }

    const totalAmount = resolvedItems.reduce(
      (sum, it) => sum + it.price * it.quantity,
      0
    );

    const allInstant = resolvedItems.every((i) => i.product_type === "instant");
    const allService = resolvedItems.every((i) => i.product_type === "service");
    const orderProductType = allInstant
      ? "instant"
      : allService
      ? "service"
      : "mixed";

    const primaryItem = resolvedItems[0];
    const orderItemId =
      resolvedItems.length === 1 ? primaryItem.id : "cart";
    const primaryFileKey =
      resolvedItems.length === 1 ? primaryItem.file_key : null;

    const orderId = crypto.randomUUID();
    const idempotencyKey = await deriveIdempotencyKey(
      env.IDEMPOTENCY_SECRET,
      orderId
    );

    // Simpan order ke D1
    await env.DB.prepare(
      `INSERT INTO orders (
         id, item_id, amount, status, product_type, progress_stage,
         customer_name, customer_email, customer_phone,
         file_key, items_json, updated_at
       ) VALUES (?, ?, ?, 'pending', ?, 'waiting_payment', ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`
    )
      .bind(
        orderId,
        orderItemId,
        totalAmount,
        orderProductType,
        customer_name,
        customer_email,
        normalizedPhone,
        primaryFileKey,
        JSON.stringify(resolvedItems)
      )
      .run();

    // return_url dinamis sesuai origin
    const origin = request.headers.get("Origin") || "";
    const allowedOrigins = [
      "https://gunsincreativa.my.id",
      "https://www.gunsincreativa.my.id",
      "https://shop.gunsincreativa.my.id",
      "https://gunsin-creativa.pages.dev",
      "https://gunsin-shop.pages.dev"
    ];
    const siteUrl = allowedOrigins.includes(origin)
      ? origin
      : (env.PUBLIC_SITE_URL || "https://gunsin-creativa.pages.dev");

    // Kirim ke Fintar
    const fintarRes = await fetch("https://api.fintar.id/v1/transactions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${env.FINTAR_API_KEY}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey
      },
      body: JSON.stringify({
        external_id: orderId,
        order_items: resolvedItems.map((it) => ({
          name: it.name,
          price: it.price,
          quantity: it.quantity
        })),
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
