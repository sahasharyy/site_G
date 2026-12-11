import { isImportKind, stageUpload, sweepStaging } from "@/lib/admin/import-run";
import { getAdminSession } from "@/lib/admin-guard";

/**
 * Upload an import file and go to its preview (D2; moved here in the security
 * review).
 *
 * This was a Server Action, and Server Actions refuse bodies over 1 MB. A real
 * attributes, media or translations file for 4 000 positions is several
 * megabytes, and a 1.27 MB file got a 413 and an error page. Raising the
 * Server Action limit would raise it for every anonymous form on the
 * storefront too, so the upload — and only the upload — is a route with its
 * own ceiling. It sits under /api/admin, so the proxy guards it (session, and
 * a same-origin check), and it answers a plain HTML form: no JavaScript.
 */

const MAX_IMPORT_BYTES = 25 * 1024 * 1024;

const see = (path: string) => new Response(null, { status: 303, headers: { Location: path } });

export async function POST(request: Request) {
  // The proxy has already refused anyone without a session; this is the
  // second lock, and it names who uploaded.
  if (!(await getAdminSession())) return new Response("unauthorized", { status: 401 });

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_IMPORT_BYTES) return see("/admin/imports?error=too_large");

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return see("/admin/imports?error=file");
  }

  const kind = String(form.get("kind") ?? "");
  if (!isImportKind(kind)) return see("/admin/imports?error=kind");

  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return see("/admin/imports?error=file");
  if (file.size > MAX_IMPORT_BYTES) return see("/admin/imports?error=too_large");

  // Abandoned previews are swept when a new one is made, rather than while a
  // page renders.
  await sweepStaging();
  const staged = await stageUpload(kind, file.name || `${kind}.csv`, Buffer.from(await file.arrayBuffer()));
  return see(`/admin/imports/${staged.id}`);
}
