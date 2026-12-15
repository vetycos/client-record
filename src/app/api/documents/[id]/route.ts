import { getUser, hasPerm } from "@/server/auth";
import { one } from "@/server/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user || !hasPerm(user, "pets.view")) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const d = await one<{ filename: string; mime: string; data: Buffer; kind: string; deleted_at: string | null }>(
    "select filename, mime, data, kind, deleted_at from vc.documents where id = $1", [id]);
  // Removed (archived) documents stay viewable only by administrators, for review before restoring.
  if (!d || (d.deleted_at && user.role !== "admin")) return new Response("Not found", { status: 404 });
  if (d.kind !== "pet_photo" && !hasPerm(user, "medical.view")) return new Response("Forbidden", { status: 403 });
  return new Response(new Uint8Array(d.data), {
    headers: {
      "Content-Type": d.mime,
      "Content-Disposition": `${d.mime === "application/pdf" || d.mime.startsWith("image/") ? "inline" : "attachment"}; filename="${encodeURIComponent(d.filename)}"`,
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
