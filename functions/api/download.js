// functions/api/download.js
export async function onRequestGet(context) {
  const { request, env } = context;

  try {
    const url = new URL(request.url);
    const id = url.searchParams.get("id");
    const itemId = url.searchParams.get("item");

    if (!id) {
      return new Response("Parameter 'id' wajib diisi", { status: 400 });
    }

    if (!env.R2) {
      return new Response("Binding R2 belum dikonfigurasi", { status: 500 });
    }

    const order = await env.DB.prepare(
      `SELECT id, fintar_payment_id, status, product_type, file_key, items_json
       FROM orders
       WHERE fintar_payment_id = ? OR id = ?
       LIMIT 1`
    )
      .bind(id, id)
      .first();

    if (!order) {
      return new Response("Order tidak ditemukan", { status: 404 });
    }

    if (order.status !== "paid") {
      return new Response("Pembayaran belum lunas. Unduhan tidak diizinkan.", {
        status: 403
      });
    }

    let fileKey = null;
    let fileName = "produk.pdf";

    if (itemId && order.items_json) {
      try {
        const items = JSON.parse(order.items_json);
        const found = (items || []).find((it) => it.id === itemId);
        if (found && found.file_key) {
          fileKey = found.file_key;
          fileName = found.name || fileName;
        }
      } catch (e) {}
    }

    if (!fileKey) {
      if (order.product_type === "instant" && order.file_key) {
        fileKey = order.file_key;
      } else if (order.items_json) {
        try {
          const items = JSON.parse(order.items_json);
          const instantItems = (items || []).filter(
            (it) => it.product_type === "instant" && it.file_key
          );
          if (instantItems.length === 1) {
            fileKey = instantItems[0].file_key;
            fileName = instantItems[0].name || fileName;
          }
        } catch (e) {}
      }
    }

    if (!fileKey) {
      return new Response("File produk tidak ditemukan pada pesanan ini.", {
        status: 404
      });
    }

    const object = await env.R2.get(fileKey);
    if (!object) {
      return new Response("File produk tidak ditemukan di penyimpanan.", {
        status: 404
      });
    }

    const ext = fileKey.includes(".")
      ? "." + fileKey.split(".").pop()
      : ".pdf";
    let safeName = String(fileName)
      .replace(/[^a-zA-Z0-9-_ ]/g, "")
      .trim();
    if (!safeName) safeName = "produk";
    if (!safeName.toLowerCase().endsWith(ext.toLowerCase())) {
      safeName += ext;
    }

    const contentType =
      object.httpMetadata?.contentType || "application/octet-stream";

    const headers = new Headers();
    headers.set("Content-Type", contentType);
    headers.set(
      "Content-Disposition",
      `attachment; filename="${safeName.replace(/"/g, "")}"`
    );
    headers.set("Cache-Control", "private, no-store");
    headers.set("X-Content-Type-Options", "nosniff");

    return new Response(object.body, { headers });
  } catch (err) {
    return new Response("Gagal mengunduh: " + (err.message || "unknown"), {
      status: 500
    });
  }
}
