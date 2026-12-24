/** Hands a file made in the browser to the person. */
export function download(content: Blob | string, name: string) {
  const url = URL.createObjectURL(typeof content === "string" ? new Blob([content], { type: "text/plain;charset=utf-8" }) : content);
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** "CRP at week 12 (mg/L), compared by arm" as a file name. */
export const fileName = (title: string, extension: string) => `${title.normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").toLowerCase().slice(0, 60).replace(/-+$/, "") || "statflow"}.${extension}`;
