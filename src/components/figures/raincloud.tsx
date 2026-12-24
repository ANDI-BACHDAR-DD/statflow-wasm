import type { Box } from "@/lib/stats/types";

type Bracket = { a: number; b: number; label: string };
type Group = { name: string; density: number[]; box: Box; points?: number[] };
const COLORS = ["var(--color-group-a)", "var(--color-group-b)"];

/** Round values for an axis, at most `count` of them. */
export function ticks(from: number, to: number, count = 6): number[] {
  const raw = (to - from) / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let k = Math.ceil(from / step - 1e-9); k * step <= to + step * 1e-9; k++) out.push(Number((k * step).toPrecision(12)));
  return out;
}

const short = (name: string) => (name.length > 20 ? `${name.slice(0, 19)}…` : name);

/** 25,000 and −4, without rounding away what tells two ticks apart. */
export const axisLabel = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: 6 }).replace("-", "−");

/** Distribution, box and, when given, every observation. Two groups get a colour each. More are told apart by their names. */
export function Raincloud({ groups, from, to, axis, label, brackets = [], compact = false }: { groups: Group[]; from: number; to: number; axis?: string | undefined; label: string; brackets?: Bracket[] | undefined; compact?: boolean }) {
  const many = groups.length > 2;
  const [W, left, right] = [560, compact ? 0 : Math.max(78, ...groups.map((g) => short(g.name).length * 8.4 + 12)), compact || !brackets.length ? 14 : 18 + brackets.length * 30];
  const rain = !compact && Boolean(groups[0]?.points);
  const row = rain ? (many ? 112 : 176) : compact ? 74 : many ? 84 : 132;
  const [cloud, boxAt, rainAt, depth] = rain ? (many ? [54, 66, 80, 22] : [96, 112, 130, 32]) : compact ? [48, 58, 0, 0] : many ? [54, 66, 0, 0] : [90, 108, 0, 0];
  const H = groups.length * row + (axis ? 52 : compact ? 0 : 26);
  const x = (v: number) => left + ((v - from) / (to - from)) * (W - left - right);
  const peak = Math.max(...groups.flatMap((g) => g.density));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="block h-auto w-full">
      {!compact && ticks(from, to).map((v) => (
        <g key={v}>
          <line x1={x(v)} x2={x(v)} y1={0} y2={groups.length * row + 4} stroke="var(--color-line)" />
          <text x={x(v)} y={groups.length * row + 20} textAnchor="middle" fontSize="14" fill="var(--color-muted)">{axisLabel(v)}</text>
        </g>
      ))}
      {groups.map((g, i) => {
        const top = i * row;
        const step = (to - from) / (g.density.length - 1);
        const curve = g.density.map((d, k) => `${x(from + k * step).toFixed(1)},${(top + cloud - (d / peak) * (cloud - 8)).toFixed(1)}`);
        const y = top + boxAt;
        const color = many ? COLORS[1]! : COLORS[i]!;
        return (
          <g key={g.name}>
            <polygon points={`${x(from)},${top + cloud} ${curve.join(" ")} ${x(to)},${top + cloud}`} fill={color} fillOpacity="0.28" />
            <polyline points={curve.join(" ")} fill="none" stroke={color} strokeWidth="2" />
            <line x1={x(g.box.low)} x2={x(g.box.high)} y1={y} y2={y} stroke={color} strokeWidth="2" />
            <rect x={x(g.box.q1)} y={y - 6} width={x(g.box.q3) - x(g.box.q1)} height={12} fill="var(--color-paper)" stroke={color} strokeWidth="2" />
            <line x1={x(g.box.median)} x2={x(g.box.median)} y1={y - 6} y2={y + 6} stroke={color} strokeWidth="4" />
            {/* The vertical scatter only keeps points apart. It carries no meaning and is the same on every load. */}
            {rain && g.points?.map((p, k) => <circle key={k} cx={x(p).toFixed(1)} cy={(top + rainAt + ((k * 0.618034) % 1) * depth).toFixed(1)} r={many ? 1.8 : 2.4} fill={color} fillOpacity="0.6" />)}
            {!compact && <text x={0} y={top + boxAt - 14} fontSize="15" fontWeight="600" fill="var(--color-ink)">{short(g.name)}</text>}
          </g>
        );
      })}
      {/* Joins two groups at their boxes. The stars say how clearly they differ. */}
      {!compact && brackets.map((b, i) => {
        const [x0, y0, y1] = [W - right + 12 + i * 30, b.a * row + boxAt, b.b * row + boxAt];
        return (
          <g key={`${b.a}-${b.b}`}>
            <path d={`M${x0 - 6},${y0} H${x0} V${y1} H${x0 - 6}`} fill="none" stroke="var(--color-ink)" strokeWidth="1.500" />
            <text transform={`translate(${x0 + 6} ${(y0 + y1) / 2}) rotate(90)`} textAnchor="middle" fontSize="14" fill="var(--color-ink)">{b.label}</text>
          </g>
        );
      })}
      {axis && <text x={(W + left - right) / 2} y={H - 6} textAnchor="middle" fontSize="15" fill="var(--color-ink)">{axis}</text>}
    </svg>
  );
}
