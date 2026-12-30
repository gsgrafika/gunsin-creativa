// functions/api/admin/products.js
import { requireAdmin, jsonResponse } from "../../_lib/auth.js";

export async function onRequestGet(context) {
  const { env } = context;

  const auth = await requireAdmin(context);
  if (!auth.ok) return auth.response;

  try {
    const { results } = await env.DB.prepare(
      `SELECT
         id, name, category, price, strike_price,
         product_type, duration_text, description,
         long_description, image_url, gallery_json,
         file_key, is_featured, active, sort_order,
         created_at, updated_at
       FROM products
       ORDER BY sort_order ASC, name ASC`
    ).all();

    const products = (results || []).map((p) => {
      let gallery = [];
      if (p.gallery_json) {
        try {
          const parsed = JSON.parse(p.gallery_json);
          if (Array.isArray(parsed)) gallery = parsed.filter(Boolean);
        } catch (e) {}
      }
      return { ...p, gallery };
    });

    return jsonResponse({
      count: products.length,
      products
    });
  } catch (err) {
    return jsonResponse({ error: err.message || "Gagal mengambil produk" }, 500);
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;

  const auth = await requireAdmin(context);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const {
      id,
      name,
      category,
      price,
      strike_price,
      product_type,
      duration_text,
      description,
      long_description,
      image_url,
      gallery_json,
      gallery,
      file_key,
      is_featured,
      active,
      sort_order
    } = body;

    const cleanId = String(id || "").trim().toLowerCase().replace(/[^a-z0-9-]/g, "-");
    if (!cleanId) {
      return jsonResponse({ error: "ID produk wajib diisi (huruf kecil, angka, tanda minus)" }, 400);
    }

    if (!name || !String(name).trim()) {
      return jsonResponse({ error: "Nama produk wajib diisi" }, 400);
    }

    const numPrice = Math.round(Number(price));
    if (!Number.isFinite(numPrice) || numPrice < 0) {
      return jsonResponse({ error: "Harga tidak valid" }, 400);
    }

    const numStrike =
      strike_price === null || strike_price === "" || strike_price === undefined
        ? null
        : Math.round(Number(strike_price));

    if (numStrike !== null && (!Number.isFinite(numStrike) || numStrike < 0)) {
      return jsonResponse({ error: "Harga coret (strike_price) tidak valid" }, 400);
    }

    // Normalisasi gallery_json
    let galleryStr = null;
    if (Array.isArray(gallery)) {
      const arr = gallery.map((s) => String(s || "").trim()).filter(Boolean);
      galleryStr = arr.length ? JSON.stringify(arr) : null;
    } else if (typeof gallery_json === "string" && gallery_json.trim()) {
      try {
        const parsed = JSON.parse(gallery_json);
        if (Array.isArray(parsed)) {
          const arr = parsed.map((s) => String(s || "").trim()).filter(Boolean);
          galleryStr = arr.length ? JSON.stringify(arr) : null;
        }
      } catch (e) {
        return jsonResponse({ error: "Format gallery_json tidak valid (harus array JSON)" }, 400);
      }
    }

    const pType = product_type === "instant" ? "instant" : "service";
    const isFeaturedVal = is_featured ? 1 : 0;
    const activeVal = active === 0 || active === false ? 0 : 1;
    const sortOrderVal = Number.isFinite(Number(sort_order)) ? Number(sort_order) : 100;

    if (pType === "instant" && activeVal === 1 && !file_key) {
      return jsonResponse(
        { error: "Produk instan yang aktif wajib memiliki file_key (upload file terlebih dahulu)" },
        400
      );
    }

    await env.DB.prepare(
      `INSERT INTO products (
         id, name, category, price, strike_price,
         product_type, duration_text, description,
         long_description, image_url, gallery_json,
         file_key, is_featured, active, sort_order,
         created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         category = excluded.category,
         price = excluded.price,
         strike_price = excluded.strike_price,
         product_type = excluded.product_type,
         duration_text = excluded.duration_text,
         description = excluded.description,
         long_description = excluded.long_description,
         image_url = excluded.image_url,
         gallery_json = excluded.gallery_json,
         file_key = excluded.file_key,
         is_featured = excluded.is_featured,
         active = excluded.active,
         sort_order = excluded.sort_order,
         updated_at = CURRENT_TIMESTAMP`
    )
      .bind(
        cleanId,
        String(name).trim(),
        String(category || "digital").trim(),
        numPrice,
        numStrike,
        pType,
        duration_text ? String(duration_text).trim() : null,
        description ? String(description).trim() : null,
        long_description ? String(long_description).trim() : null,
        image_url ? String(image_url).trim() : null,
        galleryStr,
        file_key ? String(file_key).trim() : null,
        isFeaturedVal,
        activeVal,
        sortOrderVal
      )
      .run();

    const saved = await env.DB.prepare(
      `SELECT * FROM products WHERE id = ? LIMIT 1`
    )
      .bind(cleanId)
      .first();

    return jsonResponse({ ok: true, product: saved });
  } catch (err) {
    return jsonResponse({ error: err.message || "Gagal menyimpan produk" }, 500);
  }
}
