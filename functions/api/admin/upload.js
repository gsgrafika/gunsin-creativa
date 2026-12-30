// functions/api/admin/upload.js
import { requireAdmin, jsonResponse } from "../../_lib/auth.js";

const MAX_BYTES = 90 * 1024 * 1024; // 90 MB (aman di bawah limit 100 MB Cloudflare)

export async function onRequestPost(context) {
  const { request, env } = context;

  const auth = await requireAdmin(context);
  if (!auth.ok) return auth.response;

  try {
    if (!env.R2) {
      return jsonResponse({ error: "Binding R2 belum dikonfigurasi" }, 500);
    }

    const formData = await request.formData();
    const file = formData.get("file");
    const folderRaw = formData.get("folder") || "products";
    const folder = String(folderRaw).trim().toLowerCase().replace(/[^a-z0-9-]/g, "") || "products";

    if (!file || typeof file === "string") {
      return jsonResponse({ error: "File wajib diunggah pada field 'file'" }, 400);
    }

    if (file.size > MAX_BYTES) {
      return jsonResponse(
        { error: `Ukuran file melebihi batas (${Math.round(MAX_BYTES / 1024 / 1024)} MB)` },
        413
      );
    }

    const originalName = String(file.name || "file.bin");
    const safeName = originalName
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, "-")
      .replace(/-+/g, "-");

    const uniqueKey = `${folder}/${Date.now()}-${safeName}`;
    const contentType = file.type || guessContentType(safeName);

    await env.R2.put(uniqueKey, await file.arrayBuffer(), {
      httpMetadata: { contentType }
    });

    return jsonResponse({
      ok: true,
      file_key: uniqueKey,
      original_name: originalName,
      size: file.size,
      content_type: contentType
    });
  } catch (err) {
    return jsonResponse({ error: err.message || "Gagal mengunggah file" }, 500);
  }
}

function guessContentType(filename) {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".zip")) return "application/zip";
  if (lower.endsWith(".rar")) return "application/vnd.rar";
  if (lower.endsWith(".7z")) return "application/x-7z-compressed";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  return "application/octet-stream";
}