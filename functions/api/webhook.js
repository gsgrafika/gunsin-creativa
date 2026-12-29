// functions/api/webhook.js
export async function onRequestPost(context) {
  const { request, env } = context;

  try {
    const rawBody = await request.text();
    const signature = request.headers.get("Fintar-Signature");

    if (!signature) {
      return new Response("Missing Fintar-Signature header", { status: 401 });
    }

    if (!env.FINTAR_WEBHOOK_SECRET) {
      return new Response("Webhook secret belum dikonfigurasi", { status: 500 });
    }

    const isValid = await verifyHmac(env.FINTAR_WEBHOOK_SECRET, rawBody, signature);
    if (!isValid) {
      return new Response("Invalid signature", { status: 403 });
    }

    const event = JSON.parse(rawBody);

    if (event.type !== "payment.paid") {
      return new Response("Event diabaikan", { status: 200 });
    }

    const data = event.data || {};
    const paymentRequestId = data.payment_request_id;
    const externalId = data.external_id;
    const status = data.status;

    if (status === "succeeded") {
      const updateSql = `
        UPDATE orders
        SET status = 'paid',
            paid_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP,
            progress_stage = CASE
              WHEN product_type = 'instant' THEN 'completed'
              ELSE 'paid'
            END
        WHERE %s = ? AND status != 'paid'
      `;

      if (paymentRequestId) {
        await env.DB.prepare(updateSql.replace("%s", "fintar_payment_id"))
          .bind(paymentRequestId)
          .run();
      } else if (externalId) {
        await env.DB.prepare(updateSql.replace("%s", "id"))
          .bind(externalId)
          .run();
      }
    }

    // Opsional: arsip webhook ke R2 jika binding R2 tersedia
    if (env.R2 && paymentRequestId) {
      await env.R2.put(
        `receipts/${paymentRequestId}.json`,
        rawBody,
        { httpMetadata: { contentType: "application/json" } }
      );
    }

    return new Response("OK", { status: 200 });
  } catch (err) {
    return new Response("Error: " + (err.message || "unknown"), { status: 500 });
  }
}

async function verifyHmac(secret, body, signatureHex) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuffer = await crypto.subtle.sign("HMAC", key, encoder.encode(body));
  const sigHex = [...new Uint8Array(sigBuffer)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  if (sigHex.length !== signatureHex.length) return false;
  let diff = 0;
  for (let i = 0; i < sigHex.length; i++) {
    diff |= sigHex.charCodeAt(i) ^ signatureHex.charCodeAt(i);
  }
  return diff === 0;
}