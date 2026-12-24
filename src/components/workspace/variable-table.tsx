import type { Variable } from "@/lib/datasets/types";
import { formatCount, formatValue } from "@/lib/utils";
import { Spark } from "./spark";

export const SCALE_TEXT = { NOMINAL: "Nominal", ORDINAL: "Ordinal", CONTINUOUS: "Continuous" } as const;
export const ROLE_TEXT = { ID: "Identifier", GROUP: "Group", OUTCOME: "Outcome" } as const;

/** A variable in one line, the way a results section would put it. */
export function Described({ variable: { summary: s, role, valueLabels } }: { variable: Pick<Variable, "summary" | "role" | "valueLabels"> }) {
  if (role === "ID") return <>{s.unique ? `${formatCount(s.unique)} different values` : "Identifies each case"}</>;
  if (s.histogram) return <><i>M</i> = {formatValue(s.mean!)}{s.sd !== undefined && <>, <i>SD</i> = {formatValue(s.sd)}</>}, <i>Mdn</i> = {formatValue(s.median!)}, range {formatValue(s.min!)} to {formatValue(s.max!)}</>;
  const total = s.counts?.reduce((sum, [, n]) => sum + n, 0) ?? 0;
  if (!total) return <>{s.unique ? `${formatCount(s.unique)} different values` : "No values"}</>;
  if (s.counts!.length <= 4 || s.median === undefined) {
    if (s.counts!.length > 6) return <>{formatCount(s.unique ?? s.counts!.length)} different values</>;
    return <>{s.counts!.map(([name, n]) => `${valueLabels?.[name] ?? name} ${Math.round((n / total) * 100)}%`).join(", ")}</>;
  }
  return <><i>Mdn</i> = {formatValue(s.median)}, <i>M</i> = {formatValue(s.mean!)}{s.sd !== undefined && <>, <i>SD</i> = {formatValue(s.sd)}</>}</>;
}

export const missingText = (missing: number, rowCount: number) => (missing ? `${formatCount(missing)} (${((missing / rowCount) * 100).toFixed(1)}%)` : "0");

/** The codebook as it was saved, for as long as the data is not open. */
export function VariableTable({ variables, rowCount }: { variables: Variable[]; rowCount: number }) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Variables">
      <table className="w-full min-w-[60rem] text-left">
        <thead className="border-b-2 border-ink text-sm text-muted"><tr>{["Variable", "Label", "Scale", "Missing", "Distribution", "Summary"].map((h) => <th key={h} scope="col" className="py-2 pr-5 font-medium">{h}</th>)}</tr></thead>
        <tbody>
          {variables.map((v) => (
            <tr key={v.name} className="border-b align-middle">
              <th scope="row" className="py-2 pr-5 font-semibold">{v.name}</th>
              <td className="py-2 pr-5">{v.label}{v.reverse && <span className="block text-sm font-medium text-warn">Worded in reverse</span>}</td>
              <td className="py-2 pr-5">{SCALE_TEXT[v.scale]}</td>
              <td className="num py-2 pr-5">{missingText(v.summary.missing, rowCount)}</td>
              <td className="py-2 pr-5">{v.role !== "ID" && <Spark summary={v.summary} />}</td>
              <td className="stat py-2"><Described variable={v} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
