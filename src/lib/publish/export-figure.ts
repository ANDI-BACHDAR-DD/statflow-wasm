/**
 * Turns a figure on the page into a file for a manuscript. On the page a figure borrows its colours and its typeface from
 * the style sheet, and neither goes with it into a file, so both are written into the copy.
 */
export const DPI = 300;
/** Across two columns of a journal page. */
const INCHES = 6.5;
const MARGIN = 14;
const FONT = "Libre Franklin Variable";

export type FigureFormat = "png" | "svg";

export async function figureFile(svg: SVGSVGElement, format: FigureFormat): Promise<Blob> {
  const { source, width, height } = await standalone(svg);
  if (format === "svg") return new Blob([source], { type: "image/svg+xml" });
  const pixels = Math.round(INCHES * DPI);
  const canvas = Object.assign(document.createElement("canvas"), { width: pixels, height: Math.round((pixels * height) / width) });
  const image = new Image();
  const url = URL.createObjectURL(new Blob([source], { type: "image/svg+xml" }));
  try {
    image.src = url;
    await image.decode();
    // The typeface inside the picture is read after the picture itself, and Safari does not wait for it.
    await new Promise((resolve) => setTimeout(resolve, 60));
    canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  } finally {
    URL.revokeObjectURL(url);
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("The browser could not draw the figure");
  return new Blob([withResolution(new Uint8Array(await blob.arrayBuffer()), DPI) as BlobPart], { type: "image/png" });
}

async function standalone(svg: SVGSVGElement): Promise<{ source: string; width: number; height: number }> {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const { x, y, width, height } = svg.viewBox.baseVal;
  const [w, h] = [width + 2 * MARGIN, height + 2 * MARGIN];
  copy.removeAttribute("class");
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("viewBox", `${x - MARGIN} ${y - MARGIN} ${w} ${h}`);
  copy.setAttribute("width", String(w));
  copy.setAttribute("height", String(h));
  copy.setAttribute("font-family", `'${FONT}', Arial, Helvetica, sans-serif`);
  const paper = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  for (const [name, value] of Object.entries({ x: x - MARGIN, y: y - MARGIN, width: w, height: h, fill: "#ffffff" })) paper.setAttribute(name, String(value));
  copy.prepend(paper);
  const style = document.createElementNS("http://www.w3.org/2000/svg", "style");
  style.textContent = await fontFaces(svg.textContent ?? "");
  copy.prepend(style);
  const colors = getComputedStyle(document.documentElement);
  const source = new XMLSerializer().serializeToString(copy).replace(/var\((--[\w-]+)\)/g, (_, name: string) => colors.getPropertyValue(name).trim() || "#000000");
  return { source: `<?xml version="1.0" encoding="UTF-8"?>\n${source}`, width: w, height: h };
}

/** The parts of the typeface that hold the letters of this figure, as data inside the file. Without them it falls back to Arial. */
async function fontFaces(text: string): Promise<string> {
  const letters = [...new Set(text)].map((c) => c.codePointAt(0)!);
  const rules = [...document.styleSheets].flatMap((sheet) => {
    try { return [...sheet.cssRules].map((rule) => ({ rule, base: sheet.href ?? document.baseURI })); } catch { return []; }
  }).filter((r): r is { rule: CSSFontFaceRule; base: string } => r.rule instanceof CSSFontFaceRule && r.rule.style.getPropertyValue("font-family").replace(/["']/g, "") === FONT && covers(r.rule.style.getPropertyValue("unicode-range"), letters));
  const faces = await Promise.all(rules.map(async ({ rule, base }) => {
    const address = /url\(["']?([^"')]+)["']?\)/.exec(rule.style.getPropertyValue("src"))?.[1];
    if (!address) return "";
    try {
      const bytes = new Uint8Array(await (await fetch(new URL(address, base))).arrayBuffer());
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return `@font-face{font-family:'${FONT}';font-weight:100 900;src:url(data:font/woff2;base64,${btoa(binary)}) format('woff2');unicode-range:${rule.style.getPropertyValue("unicode-range") || "U+0-10FFFF"}}`;
    } catch {
      return "";
    }
  }));
  return faces.join("");
}

/** Whether a CSS unicode-range, such as "U+0-FF, U+131", holds one of these characters. */
export function covers(range: string, letters: number[]): boolean {
  if (!range.trim()) return true;
  return range.split(",").some((part) => {
    const [from, to] = part.trim().replace(/^U\+/i, "").split("-") as [string, string?];
    const [low, high] = [parseInt(from.replaceAll("?", "0"), 16), parseInt(to ?? from.replaceAll("?", "F"), 16)];
    return letters.some((c) => c > 32 && c >= low && c <= high);
  });
}

/** Writes the resolution into a PNG. Without it, Word and journals take the picture for 72 or 96 DPI and print it far too large. */
export function withResolution(png: Uint8Array, dpi: number): Uint8Array {
  const chunk = new Uint8Array(21);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // pHYs
  const perMetre = Math.round(dpi / 0.0254);
  view.setUint32(8, perMetre);
  view.setUint32(12, perMetre);
  chunk[16] = 1;
  view.setUint32(17, crc32(chunk.subarray(4, 17)));
  // Right after the header, which is always the first 33 bytes.
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, 33));
  out.set(chunk, 33);
  out.set(png.subarray(33), 33 + chunk.length);
  return out;
}

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
