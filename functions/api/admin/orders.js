// functions/api/admin/orders.js
import { requireAdmin, jsonResponse } from "../../_lib/auth.js";

const ALLOWED_PROGRESS = new Set([
  "waiting_payment",
  "paid",
  "in_progress",
  "review",
  "completed"
]);

export async function onRequestGet(context) {
  const { request, env } = context;

  const auth = await requireAdmin(context);
  if (!auth.ok) return auth.response;

  try {
    const url = new URL(request.url);
    const status = url.searchParams.get("status");
    const productType = url.searchParams.get("product_type");
    const progress = url.searchParams.get("progress_stage");
    const q = (url.searchParams.get("q") || "").trim();

    let sql = `
      SELECT
        o.id, o.fintar_payment_id, o.item_id, o.amount, o.status,
        o.product_type, o.progress_stage, o.file_key,
        o.customer_name, o.customer_email, o.customer_phone,
        o.created_at, o.paid_at, o.updated_at,
        p.name AS item_name
      FROM orders o
      LEFT JOIN products p ON p.id = o.item_id
      WHERE 1 = 1
    `;
    const binds = [];

    if (status) {
      sql += ` AND o.status = ?`;
      binds.push(status);
    }
    if (productType) {
      sql += ` AND o.product_type = ?`;
      binds.push(productType);
    }
    if (progress) {
      sql += ` AND o.progress_stage = ?`;
      binds.push(progress);
    }
    if (q) {
      sql += ` AND (
        o.id LIKE ? OR
        o.fintar_payment_id LIKE ? OR
        o.customer_email LIKE ? OR
        o.customer_name LIKE ? OR
        o.customer_phone LIKE ?
      )`;
      const like = `%${q}%`;
      binds.push(like, like, like, like, like);
    }

    sql += ` ORDER BY o.created_at DESC LIMIT 200`;

    const stmt = env.DB.prepare(sql);
    const { results } = binds.length
      ? await stmt.bind(...binds).all()
      : await stmt.all();

    const orders = (results || []).map((order) => {
      const isPaid = order.status === "paid";
      const downloadUrl =
        isPaid && order.product_type === "instant" && order.file_key
          ? `/api/download?id=${encodeURIComponent(order.fintar_payment_id || order.id)}`
          : null;

      return {
        ...order,
        item_name: order.item_name || order.item_id,
        delivery_url: downloadUrl
      };
    });

    return jsonResponse({ count: orders.length, orders });
  } catch (err) {
    return jsonResponse({ error: err.message || "Gagal mengambil pesanan" }, 500);
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;

  const auth = await requireAdmin(context);
  if (!auth.ok) return auth.response;

  try {
    const body = await request.json();
    const { id, order_id, fintar_payment_id, progress_stage } = body;
    const targetId = id || order_id || fintar_payment_id;

    if (!targetId) {
      return jsonResponse({ error: "order_id atau fintar_payment_id wajib diisi" }, 400);
    }

    if (!progress_stage || !ALLOWED_PROGRESS.has(progress_stage)) {
      return jsonResponse(
        {
          error:
            "progress_stage tidak valid. Pilihan: waiting_payment, paid, in_progress, review, completed"
        },
        400
      );
    }

    const existing = await env.DB.prepare(
      `SELECT id, status, progress_stage FROM orders WHERE id = ? OR fintar_payment_id = ? LIMIT 1`
    )
      .bind(targetId, targetId)
      .first();

    if (!existing) {
      return jsonResponse({ error: "Pesanan tidak ditemukan" }, 404);
    }

    if (existing.status !== "paid" && progress_stage !== "waiting_payment") {
      return jsonResponse(
        { error: "Status pembayaran belum lunas. Hanya bisa diubah ke waiting_payment." },
        400
      );
    }

    await env.DB.prepare(
      `UPDATE orders
       SET progress_stage = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`
    )
      .bind(progress_stage, existing.id)
      .run();

    return jsonResponse({
      ok: true,
      order_id: existing.id,
      progress_stage
    });
  } catch (err) {
    return jsonResponse({ error: err.message || "Gagal mengubah progress" }, 500);
  }
}