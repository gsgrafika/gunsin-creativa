// functions/api/products.js
export async function onRequestGet(context) {
  const { request, env } = context;

  try {
    const url = new URL(request.url);
    const type = url.searchParams.get("type");
    const category = url.searchParams.get("category");
    const q = (url.searchParams.get("q") || "").trim();
    const id = url.searchParams.get("id");

    let sql = `SELECT
         id, name, category, price, strike_price,
         product_type, duration_text, description,
         long_description, image_url, gallery_json,
         is_featured, sort_order
       FROM products
       WHERE active = 1`;
    const binds = [];

    if (id) {
      sql += ` AND id = ?`;
      binds.push(id);
    }
    if (type) {
      sql += ` AND product_type = ?`;
      binds.push(type);
    }
    if (category) {
      sql += ` AND category = ?`;
      binds.push(category);
    }
    if (q) {
      sql += ` AND (name LIKE ? OR description LIKE ? OR category LIKE ?)`;
      const like = `%${q}%`;
      binds.push(like, like, like);
    }

    sql += ` ORDER BY sort_order ASC, name ASC`;

    const stmt = env.DB.prepare(sql);
    const { results } = binds.length
      ? await stmt.bind(...binds).all()
      : await stmt.all();

    const products = (results || []).map((p) => {
      let gallery = [];
      if (p.gallery_json) {
        try {
          const parsed = JSON.parse(p.gallery_json);
          if (Array.isArray(parsed)) {
            gallery = parsed.filter(Boolean);
          }
        } catch (e) {}
      }

      const cover = p.image_url || (gallery.length ? gallery[0] : null);
      const images = [];
      if (cover) images.push(cover);
      gallery.forEach((u) => {
        if (u && !images.includes(u)) images.push(u);
      });

      return {
        ...p,
        image_url: cover,
        gallery,
        images
      };
    });

    return jsonResponse({
      count: products.length,
      products
    });
  } catch (err) {
    return jsonResponse(
      { error: err.message || "Gagal mengambil daftar produk" },
      500
    );
  }
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=30"
    }
  });
}
