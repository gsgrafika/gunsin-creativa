// functions/api/my-orders.js
// Endpoint: GET /api/my-orders
// Header: Authorization: Bearer <google_id_token>

const GOOGLE_CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const ALLOWED_ISS = new Set([
  "accounts.google.com",
  "https://accounts.google.com"
]);

export async function onRequestGet(context) {
  const { request, env } = context;

  try {
    const auth = request.headers.get("Authorization") || "";
    if (!auth.startsWith("Bearer ")) {
      return jsonResponse({ error: "Token Google tidak ditemukan" }, 401);
    }

    const token = auth.slice(7).trim();
    if (!token) {
      return jsonResponse({ error: "Token kosong" }, 401);
    }

    const expectedAud = env.GOOGLE_CLIENT_ID;
    if (!expectedAud) {
      return jsonResponse(
        { error: "GOOGLE_CLIENT_ID belum dikonfigurasi di server" },
        500
      );
    }

    const payload = await verifyGoogleIdToken(token, expectedAud);
    const email = String(payload.email || "").trim().toLowerCase();

    if (!email || payload.email_verified === false) {
      return jsonResponse(
        { error: "Email Google belum terverifikasi" },
        401
      );
    }

    const { results } = await env.DB.prepare(
      `SELECT
         id, fintar_payment_id, item_id, amount, status,
         product_type, progress_stage, file_key,
         customer_name, customer_email, customer_phone,
         created_at, paid_at, updated_at
       FROM orders
       WHERE LOWER(customer_email) = ?
       ORDER BY created_at DESC
       LIMIT 50`
    )
      .bind(email)
      .all();

    const orders = (results || []).map((order) => {
      const isPaid = order.status === "paid";
      const downloadUrl =
        isPaid && order.product_type === "instant" && order.file_key
          ? `/api/download?id=${encodeURIComponent(
              order.fintar_payment_id || order.id
            )}`
          : null;

      return {
        order_id: order.id,
        fintar_payment_id: order.fintar_payment_id,
        item_id: order.item_id,
        amount: order.amount,
        status: order.status,
        product_type: order.product_type || "service",
        progress_stage:
          order.progress_stage || (isPaid ? "paid" : "waiting_payment"),
        delivery_url: downloadUrl,
        download_url: downloadUrl,
        customer_name: order.customer_name,
        customer_email: order.customer_email,
        customer_phone: order.customer_phone,
        created_at: order.created_at,
        paid_at: order.paid_at,
        updated_at: order.updated_at
      };
    });

    return jsonResponse({
      email,
      name: payload.name || "",
      picture: payload.picture || "",
      count: orders.length,
      orders
    });
  } catch (err) {
    const status = err.status || 500;
    return jsonResponse(
      { error: err.message || "Gagal mengambil pesanan" },
      status
    );
  }
}

async function verifyGoogleIdToken(token, expectedAud) {
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw httpError(401, "Format token tidak valid");
  }

  const [headerB64, payloadB64, sigB64] = parts;

  let header, payload;
  try {
    header = JSON.parse(b64UrlDecodeToString(headerB64));
    payload = JSON.parse(b64UrlDecodeToString(payloadB64));
  } catch (e) {
    throw httpError(401, "Token tidak dapat dibaca");
  }

  if (header.alg !== "RS256") {
    throw httpError(401, "Algoritma token tidak didukung");
  }

  // Validasi klaim dasar
  if (!ALLOWED_ISS.has(payload.iss)) {
    throw httpError(401, "Issuer token tidak valid");
  }

  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(expectedAud)) {
    throw httpError(401, "Audience token tidak cocok");
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp <= nowSec) {
    throw httpError(401, "Token sudah kedaluwarsa");
  }

  // Ambil JWKS Google & cari key berdasarkan kid
  const jwks = await fetchJwks();
  const jwk = (jwks.keys || []).find((k) => k.kid === header.kid);
  if (!jwk) {
    throw httpError(401, "Kunci verifikasi Google tidak ditemukan");
  }

  // Import JWK sebagai public key RSA
  const cryptoKey = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );

  const data = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signature = b64UrlDecodeToUint8Array(sigB64);

  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    cryptoKey,
    signature,
    data
  );

  if (!valid) {
    throw httpError(401, "Tanda tangan token tidak valid");
  }

  return payload;
}

let jwksCache = { data: null, exp: 0 };

async function fetchJwks() {
  const now = Date.now();
  if (jwksCache.data && now < jwksCache.exp) {
    return jwksCache.data;
  }

  const res = await fetch(GOOGLE_CERTS_URL, {
    headers: { "Cache-Control": "public, max-age=3600" }
  });
  if (!res.ok) {
    throw httpError(502, "Gagal mengambil kunci publik Google");
  }
  const data = await res.json();
  jwksCache = { data, exp: now + 60 * 60 * 1000 }; // cache 1 jam
  return data;
}

function b64UrlDecodeToString(str) {
  const bytes = b64UrlDecodeToUint8Array(str);
  return new TextDecoder("utf-8").decode(bytes);
}

function b64UrlDecodeToUint8Array(str) {
  let s = str.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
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