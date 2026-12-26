import { MOST_BYTES, saveFile, type FileKind } from "@/lib/market/files";
import { Problem } from "@/lib/problem";
import { context } from "@/lib/session";

/** Takes one PDF as the request's whole body. */
export async function POST(request: Request) {
  // Another site can't send this header without asking first, so it can't upload for someone who is logged in.
  const name = request.headers.get("x-file-name");
  const kind = new URL(request.url).searchParams.get("kind") as FileKind;
  if (name === null || !["business", "loan"].includes(kind)) return Response.json({ problem: "Something in the form isn’t right." }, { status: 400 });
  try {
    const me = await context();
    if (!me) return Response.json({ problem: "Log in with your wallet first." }, { status: 401 });
    if (Number(request.headers.get("content-length") ?? 0) > MOST_BYTES) throw new Problem("That file is over 4 MB. Save a smaller PDF and try again.");
    const bytes = new Uint8Array(await request.arrayBuffer());
    let readable = "document.pdf";
    try {
      readable = decodeURIComponent(name);
    } catch {
      // A name that can't be read still has a file behind it.
    }
    return Response.json(await saveFile(me, kind, readable, bytes));
  } catch (error) {
    if (error instanceof Problem) return Response.json({ problem: error.message }, { status: 400 });
    console.error(error);
    return Response.json({ problem: "The upload didn’t work. Try again." }, { status: 500 });
  }
}
