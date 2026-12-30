// functions/api/download.js
export async function onRequestGet(context) {
  const { request, env } = context;

  try {
    const url = new URL(request.url);
    const id = url.searchParams.get("id");

    if (!id) {
      return new Response("Parameter 'id' wajib diisi", { status: 400 });
    }

    if (!env.R2) {
      return new Response("Binding R2 belum dikonfigurasi", { status: 500 });
    }

    const order = await env.DB.prepare(
      `SELECT id, fintar_payment_id, status, product_type, file_key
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

    if (order.product_type !== "instant" || !order.file_key) {
      return new Response("Produk ini tidak memiliki file unduhan.", {
        status: 400
      });
    }

    const object = await env.R2.get(order.file_key);
    if (!object) {
      return new Response("File produk tidak ditemukan di penyimpanan.", {
        status: 404
      });
    }

    const filename = order.file_key.split("/").pop() || "produk.pdf";
    const contentType =
      object.httpMetadata?.contentType || "application/octet-stream";

    const headers = new Headers();
    headers.set("Content-Type", contentType);
    headers.set(
      "Content-Disposition",
      `attachment; filename="${filename.replace(/"/g, "")}"`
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