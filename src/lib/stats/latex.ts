import type { ResultTable } from "./types";

const SYMBOLS: Record<string, string> = {
  "−": "$-$", "–": "--", "—": "---", "×": "$\\times$", "²": "$^2$", "≥": "$\\geq$", "≤": "$\\leq$", "±": "$\\pm$", "…": "\\ldots{}", "∗": "$^{*}$", "’": "'", "‘": "`", "“": "``", "”": "''",
  "α": "$\\alpha$", "β": "$\\beta$", "ε": "$\\varepsilon$", "η": "$\\eta$", "ρ": "$\\rho$", "χ": "$\\chi$", "ω": "$\\omega$", "Δ": "$\\Delta$", "μ": "$\\mu$", "µ": "$\\mu$", "°": "$^{\\circ}$", "³": "$^3$",
  "<": "$<$", ">": "$>$", "%": "\\%", "&": "\\&", "_": "\\_", "#": "\\#", "$": "\\$", "{": "\\{", "}": "\\}", "\\": "\\textbackslash{}", "~": "\\textasciitilde{}", "^": "\\textasciicircum{}",
};
const SPECIAL = new RegExp(`[${Object.keys(SYMBOLS).map((c) => (/[\\\]^-]/.test(c) ? `\\${c}` : c)).join("")}]`, "gu");
const escape = (text: string) => text.replace(SPECIAL, (c) => SYMBOLS[c] ?? c);

/** Markup to LaTeX. *Stars* become italics, and everything LaTeX would trip over is escaped. */
export function toLatex(text: string): string {
  return text.split("*").map((part, i) => (i % 2 === 1 ? `\\textit{${escape(part)}}` : escape(part))).join("");
}

/** From this many columns on, a table is set smaller to fit on a page. */
const WIDE = 8;

/** A booktabs table, ready for Overleaf. Needs \usepackage{booktabs,threeparttable} in the preamble. */
export function latexTable(table: ResultTable, label: string): string {
  // A cell that starts with a bracket would be read as an option of the line break above it, so it is wrapped.
  const cell = (text: string) => { const out = toLatex(text); return out.startsWith("[") ? `{${out}}` : out; };
  const row = (cells: string[]) => `    ${cells.map(cell).join(" & ")} \\\\`;
  return [
    "% \\usepackage{booktabs,threeparttable}",
    "\\begin{table}[htbp]",
    "  \\centering",
    ...(table.columns.length >= WIDE ? ["  \\footnotesize", "  \\setlength{\\tabcolsep}{4pt}"] : []),
    "  \\begin{threeparttable}",
    `  \\caption{${toLatex(table.title)}}`,
    `  \\label{tab:${label}}`,
    `  \\begin{tabular}{l${"r".repeat(table.columns.length - 1)}}`,
    "    \\toprule",
    row(table.columns),
    "    \\midrule",
    ...table.rows.map(row),
    "    \\bottomrule",
    "  \\end{tabular}",
    ...(table.note ? ["  \\begin{tablenotes}[flushleft]", `    \\small \\item \\textit{Note.} ${toLatex(table.note)}`, "  \\end{tablenotes}"] : []),
    "  \\end{threeparttable}",
    "\\end{table}",
  ].join("\n");
}
