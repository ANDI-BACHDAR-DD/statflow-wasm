import type { Box } from "@/lib/stats/types";

type Group = { name: string; density: number[]; box: Box; points?: number[] };
const COLORS = ["var(--color-group-a)", "var(--color-group-b)"];

/** Round values for an axis, at most `count` of them. */
export function ticks(from: number, to: number, count = 6): number[] {
  const raw = (to - from) / count;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= raw)!;
  const out: number[] = [];
  for (let v = Math.ceil(from / step) * step; v <= to + 1e-9; v += step) out.push(Number(v.toFixed(6)));
  return out;
}

/** Distribution, box and, when given, every observation, for up to two groups. */
export function Raincloud({ groups, from, to, axis, label, compact = false }: { groups: Group[]; from: number; to: number; axis?: string; label: string; compact?: boolean }) {
  const [W, left, right] = [560, compact ? 0 : 78, 14];
  const row = groups[0]?.points ? 176 : compact ? 74 : 132;
  const [cloud, boxAt, rainAt] = groups[0]?.points ? [96, 112, 130] : compact ? [48, 58, 0] : [90, 108, 0];
  const H = groups.length * row + (axis ? 52 : compact ? 0 : 26);
  const x = (v: number) => left + ((v - from) / (to - from)) * (W - left - right);
  const peak = Math.max(...groups.flatMap((g) => g.density));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="block h-auto w-full">
      {!compact && ticks(from, to).map((v) => (
        <g key={v}>
          <line x1={x(v)} x2={x(v)} y1={0} y2={groups.length * row + 4} stroke="var(--color-line)" />
          <text x={x(v)} y={groups.length * row + 20} textAnchor="middle" fontSize="14" fill="var(--color-muted)">{v}</text>
        </g>
      ))}
      {groups.map((g, i) => {
        const top = i * row;
        const step = (to - from) / (g.density.length - 1);
        const curve = g.density.map((d, k) => `${x(from + k * step).toFixed(1)},${(top + cloud - (d / peak) * (cloud - 8)).toFixed(1)}`);
        const y = top + boxAt;
        const color = COLORS[i % 2]!;
        return (
          <g key={g.name}>
            <polygon points={`${x(from)},${top + cloud} ${curve.join(" ")} ${x(to)},${top + cloud}`} fill={color} fillOpacity="0.28" />
            <polyline points={curve.join(" ")} fill="none" stroke={color} strokeWidth="2" />
            <line x1={x(g.box.low)} x2={x(g.box.high)} y1={y} y2={y} stroke={color} strokeWidth="2" />
            <rect x={x(g.box.q1)} y={y - 6} width={x(g.box.q3) - x(g.box.q1)} height={12} fill="var(--color-paper)" stroke={color} strokeWidth="2" />
            <line x1={x(g.box.median)} x2={x(g.box.median)} y1={y - 6} y2={y + 6} stroke={color} strokeWidth="4" />
            {/* The vertical scatter only keeps points apart. It carries no meaning and is the same on every load. */}
            {g.points?.map((p, k) => <circle key={k} cx={x(p).toFixed(1)} cy={(top + rainAt + ((k * 0.618034) % 1) * 32).toFixed(1)} r="2.4" fill={color} fillOpacity="0.6" />)}
            {!compact && <text x={0} y={top + boxAt - 14} fontSize="15" fontWeight="600" fill="var(--color-ink)">{g.name}</text>}
          </g>
        );
      })}
      {axis && <text x={(W + left - right) / 2} y={H - 6} textAnchor="middle" fontSize="15" fill="var(--color-ink)">{axis}</text>}
    </svg>
  );
}
