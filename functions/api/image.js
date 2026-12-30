// functions/api/image.js
const ALLOWED_EXT = [".jpg", ".jpeg", ".png", ".webp", ".gif"];

export async function onRequestGet(context) {
  const { request, env } = context;

  try {
    const url = new URL(request.url);
    const key = url.searchParams.get("key") || "";

    if (!key) {
      return new Response("Parameter 'key' wajib diisi", { status: 400 });
    }

    // Hanya izinkan thumbnail (mencegah akses ke file produk berbayar di products/)
    if (!key.startsWith("thumbnails/") || key.includes("..")) {
      return new Response("Akses ditolak", { status: 403 });
    }

    const lower = key.toLowerCase();
    if (!ALLOWED_EXT.some(ext => lower.endsWith(ext))) {
      return new Response("Tipe file tidak diizinkan", { status: 403 });
    }

    if (!env.R2) {
      return new Response("Binding R2 belum dikonfigurasi", { status: 500 });
    }

    const object = await env.R2.get(key);
    if (!object) {
      return new Response("Gambar tidak ditemukan", { status: 404 });
    }

    const headers = new Headers();
    headers.set(
      "Content-Type",
      object.httpMetadata?.contentType || guessImageType(lower)
    );
    headers.set("Cache-Control", "public, max-age=86400");
    headers.set("X-Content-Type-Options", "nosniff");

    return new Response(object.body, { headers });
  } catch (err) {
    return new Response("Gagal memuat gambar: " + (err.message || "unknown"), {
      status: 500
    });
  }
}

function guessImageType(lower) {
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  return "image/jpeg";
}