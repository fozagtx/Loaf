/** Makes a plain PDF from text: A4 pages, one font. Enough for an agreement, with nothing to install. */
export function textPdf(title: string, text: string): Uint8Array {
  const [width, height, margin, size, line] = [595, 842, 56, 10.5, 15];
  const most = Math.floor((width - 2 * margin) / (size * 0.5));
  const lines = text.split("\n").flatMap((row) => wrap(row, most));
  const perPage = Math.floor((height - 2 * margin) / line);
  const pages = Array.from({ length: Math.ceil(lines.length / perPage) }, (_, i) => lines.slice(i * perPage, (i + 1) * perPage));

  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(" ")}] >>`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>", `<< /Title ${quote(title)} /Producer (Loaf) >>`];
  for (const [i, page] of pages.entries()) {
    const body = `BT /F1 ${size} Tf ${line} TL ${margin} ${height - margin} Td ${page.map((row) => `${quote(row)} Tj T*`).join("\n")} ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${width} ${height}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${6 + i * 2} 0 R >>`, `<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
  }

  let file = "%PDF-1.4\n";
  const starts = objects.map((object, i) => {
    const start = file.length;
    file += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return start;
  });
  const table = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts.map((start) => `${String(start).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 4 0 R >>\nstartxref\n${table}\n%%EOF\n`;
  return Uint8Array.from(Buffer.from(file, "latin1"));
}

/** The font only has Western European letters, so others lose their accents or become "?". */
const plain = (text: string) =>
  [...text.replaceAll(/[‘’]/g, "'").replaceAll(/[“”]/g, '"').replaceAll(/[–—]/g, "-").replaceAll("…", "...")]
    .map((letter) => (letter.charCodeAt(0) < 256 ? letter : letter.normalize("NFD").replaceAll(/[^\x20-\xff]/g, "") || "?"))
    .join("");

const quote = (text: string) => `(${plain(text).replaceAll(/[\\()]/g, "\\$&")})`;

function wrap(row: string, most: number): string[] {
  const lines = [""];
  for (const word of row.split(" ")) {
    const last = lines[lines.length - 1];
    if (last && last.length + word.length + 1 > most) lines.push(word);
    else lines[lines.length - 1] = last ? `${last} ${word}` : word;
  }
  return lines;
}
