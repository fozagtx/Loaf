/** A private PDF: never cached by anyone in between, and never run as a page. */
export const pdfResponse = (bytes: Uint8Array, name: string) =>
  new Response(Buffer.from(bytes), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name.toLowerCase().endsWith(".pdf") ? name : `${name}.pdf`)}`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
