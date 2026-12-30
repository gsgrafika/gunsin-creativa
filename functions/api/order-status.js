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
         o.product_type, o.progress_stage, o.file_key, o.items_json,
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

    return jsonResponse(buildOrderResponse(order));
  } catch (err) {
    return jsonResponse(
      { error: err.message || "Terjadi kesalahan server" },
      500
    );
  }
}

function buildOrderResponse(order) {
  const isPaid = order.status === "paid";
  let items = [];

  if (order.items_json) {
    try {
      const parsed = JSON.parse(order.items_json);
      if (Array.isArray(parsed)) items = parsed;
    } catch (e) {}
  }

  if (!items.length) {
    items = [
      {
        id: order.item_id,
        name: order.item_name || order.item_id,
        price: order.amount,
        quantity: 1,
        product_type: order.product_type || "service",
        file_key: order.file_key || null
      }
    ];
  }

  const orderRef = encodeURIComponent(order.fintar_payment_id || order.id);

  const enrichedItems = items.map((it) => {
    let downloadUrl = null;
    if (isPaid && it.product_type === "instant" && it.file_key) {
      downloadUrl = `/api/download?id=${orderRef}&item=${encodeURIComponent(it.id)}`;
    }
    return { ...it, download_url: downloadUrl };
  });

  const downloads = enrichedItems
    .filter((it) => it.download_url)
    .map((it) => ({
      id: it.id,
      name: it.name,
      download_url: it.download_url
    }));

  const singleDownload =
    downloads.length === 1 ? downloads[0].download_url : null;

  let displayName = order.item_name || order.item_id;
  if (enrichedItems.length > 1 || order.item_id === "cart") {
    displayName = enrichedItems
      .map((it) => `${it.name}${it.quantity > 1 ? " x" + it.quantity : ""}`)
      .join(", ");
  }

  return {
    order_id: order.id,
    fintar_payment_id: order.fintar_payment_id,
    item_id: order.item_id,
    item_name: displayName,
    items: enrichedItems,
    downloads,
    amount: order.amount,
    status: order.status,
    product_type: order.product_type || "service",
    progress_stage:
      order.progress_stage || (isPaid ? "paid" : "waiting_payment"),
    delivery_url: singleDownload,
    download_url: singleDownload,
    customer_name: order.customer_name,
    customer_email: order.customer_email,
    customer_phone: order.customer_phone,
    created_at: order.created_at,
    paid_at: order.paid_at,
    updated_at: order.updated_at
  };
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
