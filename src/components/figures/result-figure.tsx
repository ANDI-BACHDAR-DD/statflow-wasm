import { formatter } from "@/lib/stats/format";
import type { Figure } from "@/lib/stats/types";
import { axisLabel, Raincloud, ticks } from "./raincloud";

const { r, n } = formatter("en");
const [A, B, INK, MUTED, LINE] = ["var(--color-group-a)", "var(--color-group-b)", "var(--color-ink)", "var(--color-muted)", "var(--color-line)"];
type Of<K extends Figure["kind"]> = Extract<Figure, { kind: K }>;

/** Two groups over time, with the moment one of them changed. */
function Trends({ f, compact }: { f: Of<"trends">; compact: boolean }) {
    const all = f.series.flatMap((s) => s.values);
  const spread = Math.max(...all) - Math.min(...all) || 1;
  const [min, max] = [Math.min(...all) - spread * 0.06, Math.max(...all) + spread * 0.09];
  const marks = ticks(min, max, 5);
  const [W, H, left, right, top, bottom] = compact ? [560, 190, 4, 4, 10, 10] : [560, 350, Math.max(34, ...marks.map((v) => axisLabel(v).length * 8 + 12)), 146, 44, 30];
  const every = Math.max(1, Math.ceil((f.periods.length * Math.max(...f.periods.map((p) => p.length)) * 9) / (W - left - right)));
  const x = (i: number) => left + (i / (f.periods.length - 1)) * (W - left - right);
  const y = (v: number) => top + (1 - (v - min) / (max - min)) * (H - top - bottom);
  const change = (x(f.change - 1) + x(f.change)) / 2;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${f.axis} for ${f.series.map((s) => s.name.toLowerCase()).join(" and ")}${f.series.map((s) => `. ${s.name}: from ${n(s.values[0]!)} to ${n(s.values.at(-1)!)}`).join("")}. The change came in ${f.periods[f.change]}.`} className="block h-auto w-full">
      {!compact && marks.map((v) => <g key={v}><line x1={left} x2={W - right} y1={y(v)} y2={y(v)} stroke={LINE} /><text x={left - 8} y={y(v) + 4.5} textAnchor="end" fontSize="14" fill={MUTED}>{axisLabel(v)}</text></g>)}
      <line x1={change} x2={change} y1={top} y2={H - bottom} stroke={INK} strokeWidth="1.500" strokeDasharray="5 4" />
      {!compact && <text x={0} y={16} fontSize="15" fill={INK}>{f.axis}</text>}
      {!compact && <text x={change + 8} y={top + 2} fontSize="14" fill={INK}>{f.event ?? "Change"}</text>}
      {f.series.map((s, i) => {
        const color = i ? B : A;
        return (
          <g key={s.name}>
            <polyline points={s.values.map((v, k) => `${x(k)},${y(v)}`).join(" ")} fill="none" stroke={color} strokeWidth={compact ? 5 : 2.5} />
            {!compact && s.values.map((v, k) => <circle key={k} cx={x(k)} cy={y(v)} r="4" fill={color} />)}
            {!compact && <text x={W - right + 12} y={y(s.values.at(-1)!) + 5} fontSize="15" fontWeight="600" fill={INK}>{s.name}</text>}
          </g>
        );
      })}
      {!compact && f.periods.map((p, i) => i % every === 0 && <text key={p} x={x(i)} y={H - bottom + 20} textAnchor="middle" fontSize="14" fill={MUTED}>{p}</text>)}
    </svg>
  );
}

/** A Love plot: how different the groups were before matching, and how different they are after. */
function Balance({ f }: { f: Of<"balance"> }) {
  const name = (label: string) => (label.length > 30 ? `${label.slice(0, 29)}…` : label);
  const [W, left, right, row] = [560, Math.max(182, ...f.covariates.map((c) => name(c.label).length * 7.4 + 14)), 14, 46];
  const H = f.covariates.length * row + 58;
  const x = (v: number) => left + (Math.min(Math.abs(v), 1) / 1) * (W - left - right);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Standardized differences before and after matching. ${f.covariates.map((c) => `${c.label}: ${n(Math.abs(c.before))} before, ${n(Math.abs(c.after))} after`).join(". ")}.`} className="block h-auto w-full">
      {[0, 0.25, 0.5, 0.75, 1].map((v) => <g key={v}><line x1={x(v)} x2={x(v)} y1={0} y2={H - 54} stroke={LINE} /><text x={x(v)} y={H - 36} textAnchor="middle" fontSize="14" fill={MUTED}>{v}</text></g>)}
      <line x1={x(0.1)} x2={x(0.1)} y1={0} y2={H - 54} stroke={INK} strokeWidth="1.500" strokeDasharray="5 4" />
      {f.covariates.map((c, i) => {
        const y = i * row + row / 2;
        return (
          <g key={c.label}>
            <text x={0} y={y + 5} fontSize="14" fill={INK}>{name(c.label)}</text>
            <line x1={x(c.before)} x2={x(c.after)} y1={y} y2={y} stroke={LINE} strokeWidth="3" />
            <circle cx={x(c.before)} cy={y} r="6.500" fill="var(--color-paper)" stroke={A} strokeWidth="2.500" />
            <circle cx={x(c.after)} cy={y} r="6.500" fill={B} />
          </g>
        );
      })}
      <text x={(left + W - right) / 2} y={H - 10} textAnchor="middle" fontSize="15" fill={INK}>Standardized difference between the groups</text>
    </svg>
  );
}

/** How well each survey item follows the rest of its scale. */
function Items({ f, compact }: { f: Of<"items">; compact: boolean }) {
  const name = (label: string) => (label.length > 24 ? `${label.slice(0, 23)}…` : label);
  const [W, left, right] = [560, compact ? 0 : Math.max(112, ...f.items.map((i) => name(i.label).length * 7.6 + 12)), 14];
  const end = Math.max(...f.items.map((i) => i.value)) > 0.8 ? 1 : 0.8;
  const row = compact ? 9 : 22;
  const groups = [...new Set(f.items.map((i) => i.group))];
  const at = f.items.map((item, i) => i * row + groups.indexOf(item.group) * (compact ? 6 : 12) + row / 2 + 2);
  const bottom = at.at(-1)! + row;
  const x = (v: number) => left + (Math.max(v, 0) / end) * (W - left - right);
  const low = f.items.filter((i) => i.value < f.threshold).map((i) => i.label);
  return (
    <svg viewBox={`0 0 ${W} ${bottom + (compact ? 0 : 44)}`} role="img" aria-label={`Corrected item–total correlation of ${f.items.length} items. Below the limit of ${r(f.threshold)}: ${low.join(", ") || "none"}.`} className="block h-auto w-full">
      {!compact && [0, 0.2, 0.4, 0.6, 0.8, 1].filter((v) => v <= end).map((v) => <g key={v}><line x1={x(v)} x2={x(v)} y1={0} y2={bottom} stroke={LINE} /><text x={x(v)} y={bottom + 18} textAnchor="middle" fontSize="14" fill={MUTED}>{v === 1 || !v ? v : r(v, 1)}</text></g>)}
      <line x1={x(f.threshold)} x2={x(f.threshold)} y1={0} y2={bottom} stroke={INK} strokeWidth="1.500" strokeDasharray="5 4" />
      {f.items.map((item, i) => {
        const color = item.value < f.threshold ? A : B;
        return (
          <g key={item.label}>
            {!compact && <text x={0} y={at[i]! + 4.5} fontSize="14" fill={INK} fontWeight={item.value < f.threshold ? 700 : 400}>{name(item.label)}</text>}
            <line x1={x(0)} x2={x(item.value)} y1={at[i]} y2={at[i]} stroke={color} strokeWidth={compact ? 5 : 3} />
            {!compact && <circle cx={x(item.value)} cy={at[i]} r="5" fill={color} />}
          </g>
        );
      })}
      {!compact && <text x={(left + W - right) / 2} y={bottom + 39} textAnchor="middle" fontSize="15" fill={INK}>Corrected item–total correlation</text>}
    </svg>
  );
}

/** True against false alarms at every cut-off. The diagonal is guessing. */
function Roc({ f, compact }: { f: Of<"roc">; compact: boolean }) {
  const [S, left, bottom] = compact ? [230, 0, 0] : [420, 56, 48];
  const x = (v: number) => left + v * (S - left - 6);
  const y = (v: number) => 6 + (1 - v) * (S - bottom - 12);
  const curve = [[0, 0], ...f.points, [1, 1]].map(([a, b]) => `${x(a!).toFixed(1)},${y(b!).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${S} ${S}`} role="img" aria-label={`ROC curve with an area of ${r(f.auc)}.`} className={compact ? "mx-auto block h-full max-h-28" : "block h-auto w-full max-w-md"}>
      <rect x={x(0)} y={y(1)} width={x(1) - x(0)} height={y(0) - y(1)} fill="none" stroke={LINE} />
      <polygon points={`${curve} ${x(1)},${y(0)}`} fill={B} fillOpacity="0.16" />
      <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke={INK} strokeWidth="1.500" strokeDasharray="5 4" />
      <polyline points={curve} fill="none" stroke={B} strokeWidth={compact ? 4 : 2.5} />
      {!compact && [0, 0.5, 1].map((v) => <g key={v} fontSize="14" fill={MUTED}><text x={x(v)} y={y(0) + 18} textAnchor={v === 1 ? "end" : "middle"}>{v}</text><text x={x(0) - 8} y={y(v) + 4.5} textAnchor="end">{v}</text></g>)}
      {!compact && <text x={(left + S) / 2} y={S - 6} textAnchor="middle" fontSize="14" fill={INK}>False alarms (1 − specificity)</text>}
      {!compact && <text transform={`translate(14 ${(S - bottom) / 2}) rotate(-90)`} textAnchor="middle" fontSize="14" fill={INK}>Found (sensitivity)</text>}
      {!compact && <text x={x(0.62)} y={y(0.28)} fontSize="16" fontWeight="600" fill={INK}>AUC = {r(f.auc)}</text>}
    </svg>
  );
}

/** A line over numbers, with the values that matter marked on it. */
function Curve({ f, compact }: { f: Of<"curve">; compact: boolean }) {
  const [xs, ys] = [f.points.map((p) => p[0]), f.points.map((p) => p[1])];
  const [from, to] = [Math.min(...xs), Math.max(...xs)];
  const [low, high] = [Math.min(0, ...ys), f.top ?? Math.max(...ys, ...f.lines.map((l) => l.at)) * 1.08];
  const [across, up] = [f.dots ? xs : ticks(from, to, 6), ticks(low, high, 5)];
  const [W, H, left, right, top, bottom] = compact ? [560, 190, 4, 4, 10, 10] : [560, 350, Math.max(...up.map((v) => axisLabel(v).length)) * 8 + 14, f.lines.length ? 48 : 18, 34, 52];
  const pad = f.dots ? 14 : 0;
  const x = (v: number) => left + pad + ((v - from) / (to - from)) * (W - left - right - 2 * pad);
  const y = (v: number) => top + (1 - (v - low) / (high - low)) * (H - top - bottom);
  // The height of the curve at a mark, between the two nearest points.
  const at = (v: number) => { const i = Math.max(1, xs.findIndex((p) => p >= v)); const [a, b] = [f.points[i - 1]!, f.points[i]!]; return a[1] + ((v - a[0]) / (b[0] - a[0])) * (b[1] - a[1]); };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={f.label} className="block h-auto w-full">
      {!compact && <text x={0} y={16} fontSize="15" fill={INK}>{f.y}</text>}
      {!compact && up.map((v) => <g key={v}><line x1={left} x2={W - right} y1={y(v)} y2={y(v)} stroke={LINE} /><text x={left - 8} y={y(v) + 4.5} textAnchor="end" fontSize="14" fill={MUTED}>{axisLabel(v)}</text></g>)}
      {!compact && across.map((v, i) => (across.length <= 12 || i % Math.ceil(across.length / 12) === 0) && <text key={v} x={x(v)} y={H - bottom + 20} textAnchor="middle" fontSize="14" fill={MUTED}>{axisLabel(v)}</text>)}
      {f.lines.map((l) => <g key={l.label}><line x1={left} x2={W - right} y1={y(l.at)} y2={y(l.at)} stroke={INK} strokeWidth="1.500" strokeDasharray="5 4" />{!compact && <text x={W - right + 6} y={y(l.at) + 5} fontSize="14" fill={INK}>{l.label}</text>}</g>)}
      <polyline points={f.points.map(([a, b]) => `${x(a).toFixed(1)},${y(b).toFixed(1)}`).join(" ")} fill="none" stroke={B} strokeWidth={compact ? 5 : 2.5} />
      {!compact && f.dots && f.points.map(([a, b]) => <circle key={a} cx={x(a)} cy={y(b)} r="4.5" fill={B} />)}
      {!compact && f.marks.map((m) => { const [cx, cy] = [x(m.x), y(at(m.x))]; const end = cx > W - right - 60; return <g key={m.label}><circle cx={cx} cy={cy} r="7.5" fill="var(--color-paper)" stroke={A} strokeWidth="3" /><text x={end ? cx - 12 : cx + 12} y={cy + (cy < top + 24 ? 24 : 22)} textAnchor={end ? "end" : "start"} fontSize="15" fontWeight="600" fill={INK} stroke="var(--color-paper)" strokeWidth="5" paintOrder="stroke">{m.label}</text></g>; })}
      {!compact && <text x={(left + W - right) / 2} y={H - 8} textAnchor="middle" fontSize="15" fill={INK}>{f.x}</text>}
    </svg>
  );
}

/** The figure of a saved result. `compact` is the small version in a list: no axes and no text. */
export function ResultFigure({ figure, compact = false }: { figure: Figure; compact?: boolean }) {
  switch (figure.kind) {
    case "raincloud": return <Raincloud {...figure} compact={compact} {...(compact ? { axis: undefined } : {})} label={`${figure.axis}. ${figure.groups.map((g) => `${g.name}: median ${n(g.box.median)}`).join(", ")}.`} />;
    case "trends": return <Trends f={figure} compact={compact} />;
    case "balance": return <Balance f={figure} />;
    case "items": return <Items f={figure} compact={compact} />;
    case "roc": return <Roc f={figure} compact={compact} />;
    case "curve": return <Curve f={figure} compact={compact} />;
  }
}

/** What the reader has to know to read the figure. */
export const FIGURE_NOTES: Record<Figure["kind"], string> = {
  raincloud: "Each cloud is a distribution. The box holds the middle half, with a thick line at the median.",
  trends: "Average of each group in each period. The dashed line marks the change.",
  balance: "Hollow circles are before matching, filled ones after. The dashed line marks 0.10, the usual limit.",
  items: "The dashed line marks .30. Items below it hardly belong to their scale.",
  roc: "The dashed diagonal is what guessing would achieve.",
  curve: "",
};
