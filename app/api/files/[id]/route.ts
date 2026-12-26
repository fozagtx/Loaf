import { ids } from "@/lib/jobs";
import { openFile } from "@/lib/market/files";
import { pdfResponse } from "@/lib/pdf-response";
import { context } from "@/lib/session";

export async function GET(_: Request, { params }: RouteContext<"/api/files/[id]">) {
  const { id } = await params;
  const me = await context();
  const file = me && ids.id.safeParse(id).success ? await openFile(me, id) : null;
  // The same answer whether the file is missing or private.
  return file ? pdfResponse(file.bytes, file.name) : new Response("Not found", { status: 404 });
}
