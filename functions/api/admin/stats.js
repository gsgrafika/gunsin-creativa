// functions/api/admin/stats.js
import { requireAdmin, jsonResponse } from "../../_lib/auth.js";

export async function onRequestGet(context) {
  const { env } = context;

  const auth = await requireAdmin(context);
  if (!auth.ok) return auth.response;

  try {
    const summary = await env.DB.prepare(
      `SELECT
         COUNT(*) AS total_orders,
         COALESCE(SUM(CASE WHEN status = 'paid' THEN amount ELSE 0 END), 0) AS total_revenue,
         SUM(CASE WHEN status = 'paid' THEN 1 ELSE 0 END) AS paid_orders,
         SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_orders,
         SUM(CASE WHEN status NOT IN ('paid','pending') THEN 1 ELSE 0 END) AS failed_orders
       FROM orders`
    ).first();

    const serviceActive = await env.DB.prepare(
      `SELECT COUNT(*) AS cnt
       FROM orders
       WHERE product_type = 'service'
         AND status = 'paid'
         AND progress_stage != 'completed'`
    ).first();

    const instantSold = await env.DB.prepare(
      `SELECT COUNT(*) AS cnt,
              COALESCE(SUM(amount), 0) AS revenue
       FROM orders
       WHERE product_type = 'instant'
         AND status = 'paid'`
    ).first();

    const completed = await env.DB.prepare(
      `SELECT COUNT(*) AS cnt
       FROM orders
       WHERE status = 'paid'
         AND progress_stage = 'completed'`
    ).first();

    const recent = await env.DB.prepare(
      `SELECT
         o.id, o.fintar_payment_id, o.item_id, o.amount, o.status,
         o.product_type, o.progress_stage, o.customer_name, o.customer_email,
         o.created_at, o.paid_at, p.name AS item_name
       FROM orders o
       LEFT JOIN products p ON p.id = o.item_id
       ORDER BY o.created_at DESC
       LIMIT 8`
    ).all();

    return jsonResponse({
      admin: auth.user,
      summary: {
        total_orders: Number(summary?.total_orders || 0),
        total_revenue: Number(summary?.total_revenue || 0),
        paid_orders: Number(summary?.paid_orders || 0),
        pending_orders: Number(summary?.pending_orders || 0),
        failed_orders: Number(summary?.failed_orders || 0),
        active_service_orders: Number(serviceActive?.cnt || 0),
        completed_orders: Number(completed?.cnt || 0),
        instant_sold_count: Number(instantSold?.cnt || 0),
        instant_sold_revenue: Number(instantSold?.revenue || 0)
      },
      recent_orders: recent?.results || []
    });
  } catch (err) {
    return jsonResponse({ error: err.message || "Gagal mengambil statistik" }, 500);
  }
}