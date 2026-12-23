import type { Variable } from "@/lib/datasets/types";
import { formatCount, formatValue } from "@/lib/utils";

const SCALE_TEXT = { NOMINAL: "Nominal", ORDINAL: "Ordinal", CONTINUOUS: "Continuous" } as const;

/** The shape of a variable at a glance. The numbers beside it say the same in words. */
function Spark({ summary: s }: { summary: Variable["summary"] }) {
  const values = s.histogram?.counts ?? s.counts?.map(([, n]) => n) ?? [];
  if (values.length < 2) return null;
  const top = Math.max(...values);
  const width = 120 / values.length;
  return (
    <svg viewBox="0 0 120 30" className="h-7.5 w-30" aria-hidden>
      {values.map((v, i) => <rect key={i} x={i * width + (s.histogram ? 0 : 1)} width={Math.max(width - (s.histogram ? 0.5 : 2), 1)} y={30 - (v / top) * 29} height={(v / top) * 29} fill="var(--color-group-b)" />)}
    </svg>
  );
}

function Described({ variable: { summary: s, role, valueLabels } }: { variable: Variable }) {
  if (role === "ID") return <>One value for each case</>;
  if (s.histogram) return <><i>M</i> = {formatValue(s.mean!)}, <i>SD</i> = {formatValue(s.sd!)}, <i>Mdn</i> = {formatValue(s.median!)}, range {formatValue(s.min!)} to {formatValue(s.max!)}</>;
  if (s.mean !== undefined && s.median !== undefined) return <><i>Mdn</i> = {formatValue(s.median)}, <i>M</i> = {formatValue(s.mean)}, <i>SD</i> = {formatValue(s.sd!)}</>;
  const total = s.counts!.reduce((sum, [, n]) => sum + n, 0);
  if (s.counts!.length > 6) return <>{s.unique} values</>;
  return <>{s.counts!.map(([name, n]) => `${valueLabels?.[name] ?? name} ${Math.round((n / total) * 100)}%`).join(", ")}</>;
}

/** The codebook, like the Variable View of SPSS. */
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
              <td className="num py-2 pr-5">{v.summary.missing ? `${formatCount(v.summary.missing)} (${((v.summary.missing / rowCount) * 100).toFixed(1)}%)` : "0"}</td>
              <td className="py-2 pr-5">{v.role !== "ID" && <Spark summary={v.summary} />}</td>
              <td className="stat py-2"><Described variable={v} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
