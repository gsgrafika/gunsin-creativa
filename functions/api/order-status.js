// functions/api/order-status.js
export async function onRequestGet(context) {
  const { request, env } = context;

  try {
    const url = new URL(request.url);
    const id = url.searchParams.get("id");

    if (!id) {
      return jsonResponse({ error: "Parameter 'id' wajib diisi" }, 400);
    }

    const order = await env.DB.prepare(
      `SELECT
         o.id, o.fintar_payment_id, o.item_id, o.amount, o.status,
         o.product_type, o.progress_stage, o.file_key,
         o.customer_name, o.customer_email, o.customer_phone,
         o.created_at, o.paid_at, o.updated_at,
         p.name AS item_name
       FROM orders o
       LEFT JOIN products p ON p.id = o.item_id
       WHERE o.fintar_payment_id = ? OR o.id = ?
       LIMIT 1`
    )
      .bind(id, id)
      .first();

    if (!order) {
      return jsonResponse({ error: "Order tidak ditemukan" }, 404);
    }

    const isPaid = order.status === "paid";

    const downloadUrl =
      isPaid && order.product_type === "instant" && order.file_key
        ? `/api/download?id=${encodeURIComponent(order.fintar_payment_id || order.id)}`
        : null;

    return jsonResponse({
      order_id: order.id,
      fintar_payment_id: order.fintar_payment_id,
      item_id: order.item_id,
      item_name: order.item_name || order.item_id,
      amount: order.amount,
      status: order.status,
      product_type: order.product_type || "service",
      progress_stage: order.progress_stage || (isPaid ? "paid" : "waiting_payment"),
      delivery_url: downloadUrl,
      download_url: downloadUrl,
      customer_name: order.customer_name,
      customer_email: order.customer_email,
      customer_phone: order.customer_phone,
      created_at: order.created_at,
      paid_at: order.paid_at,
      updated_at: order.updated_at
    });
  } catch (err) {
    return jsonResponse(
      { error: err.message || "Terjadi kesalahan server" },
      500
    );
  }
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    }
  });
}