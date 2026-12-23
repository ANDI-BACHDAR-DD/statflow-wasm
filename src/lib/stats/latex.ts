import type { ResultTable } from "./types";

const SYMBOLS: Record<string, string> = {
  "−": "$-$", "–": "--", "×": "$\\times$", "²": "$^2$", "α": "$\\alpha$", "ω": "$\\omega$", "χ": "$\\chi$", "β": "$\\beta$", "Δ": "$\\Delta$",
  "<": "$<$", ">": "$>$", "%": "\\%", "&": "\\&", "_": "\\_", "#": "\\#", "$": "\\$", "{": "\\{", "}": "\\}", "\\": "\\textbackslash{}", "~": "\\textasciitilde{}", "^": "\\textasciicircum{}",
};

/** Markup to LaTeX. *Stars* become italics, and everything LaTeX would trip over is escaped. */
export function toLatex(text: string): string {
  return text.split("*").map((part, i) => {
    const escaped = part.replace(/[−–×²αωχβΔ<>%&_#${}\\~^]/gu, (c) => SYMBOLS[c] ?? c);
    return i % 2 === 1 ? `\\textit{${escaped}}` : escaped;
  }).join("");
}

/** A booktabs table, ready for Overleaf. Needs \usepackage{booktabs,threeparttable} in the preamble. */
export function latexTable(table: ResultTable, label: string): string {
  const row = (cells: string[]) => `    ${cells.map(toLatex).join(" & ")} \\\\`;
  return [
    "% \\usepackage{booktabs,threeparttable}",
    "\\begin{table}[htbp]",
    "  \\centering",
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
