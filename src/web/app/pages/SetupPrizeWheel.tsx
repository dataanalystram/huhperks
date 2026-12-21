import { useId } from 'react';
import './prize-wheel.css';
import { ODDS_WEIGHT, prizeChances, type KindConfig } from '../../../shared/schemas/programs';

const palette = [
  ['#f1ff9d', '#c5f240', '#84a816', '#182318'],
  ['#fffdf4', '#f1e9d8', '#afa79b', '#20273c'],
  ['#7580a8', '#455276', '#283447', '#fffdf4'],
  ['#fce0a7', '#eebe70', '#ab763c', '#282720'],
  ['#bee4fc', '#67b0ed', '#4476ab', '#132b42'],
  ['#f8ccea', '#d485ae', '#884d77', '#321d2b'],
] as const;

const point = (r: number, turn: number) => [160 + r * Math.sin(turn * 2 * Math.PI), 160 - r * Math.cos(turn * 2 * Math.PI)] as const;

function wheelLabel(title: string, capacity: number) {
  const tokens = title.toUpperCase().split(/\s+/);
  const limit = tokens.length === 2 ? Math.min(capacity, 9) : capacity;
  const lines = [''];
  for (const token of tokens) {
    const i = lines.length - 1;
    if (i === 0 && lines[i] && lines[i]!.length + 1 + token.length > limit) lines.push(token);
    else lines[i] = lines[i] ? `${lines[i]} ${token}` : token;
  }
  return lines.map(line => line.length > capacity ? `${line.slice(0, capacity - 1)}…` : line);
}

/** HuhPerks wheel artwork shared by the draft preview and the staff result. A rotation only illustrates a saved result. */
export function SetupPrizeWheel({ prizes, rotation }: { prizes: KindConfig['spin']['prizes']; rotation?: number }) {
  const id = useId();
  const paint = (name: string) => `url(#${id}-${name})`;
  const gradient = (name: string, stops: ReadonlyArray<readonly [number, string]>) => (
    <linearGradient id={`${id}-${name}`} key={name} x2="100%" y2="100%">
      {stops.map(([offset, colour]) => <stop key={offset} offset={offset} stopColor={colour} />)}
    </linearGradient>
  );
  const odds = prizeChances(prizes);
  const total = prizes.reduce((n, prize) => n + ODDS_WEIGHT[prize.odds], 0) || 1;
  let cursor = 0;
  const slices = prizes.map((prize, i) => {
    const title = prize.title.trim() || `Prize ${i + 1}`;
    const start = cursor / total;
    cursor += ODDS_WEIGHT[prize.odds];
    const end = cursor / total;
    const spread = end - start;
    const mid = (start + end) / 2;
    const size = spread < .095 ? 7.2 : spread < .14 ? 9.5 : spread < .23 ? 11.2 : 13.6;
    const [tx, ty] = point(spread < .12 ? 94 : spread < .23 ? 84 : 77, mid);
    const angle = mid * 360 - 90;
    return {
      title, percent: odds[i], tx, ty, read: (angle > 90 ? angle - 180 : angle) / 3, size,
      lines: wheelLabel(title, spread < .105 ? 7 : spread < .17 ? 9 : 12),
      d: `M160 160 L${point(131, start).join(' ')} A131 131 0 ${spread > .5 ? 1 : 0} 1 ${point(131, end).join(' ')} Z`,
    };
  });

  return (
    <section className="hp-setup-wheel" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className={rotation === undefined ? undefined : 'hp-setup-wheel-odds'}>Prize wheel</h2>
      <div className="hp-setup-wheel-frame" aria-hidden="true">
        <span className="hp-setup-wheel-pointer" />
        <svg viewBox="0 0 320 320" className="hp-setup-wheel-rotor"
          style={rotation === undefined ? undefined : { transform: `rotate(${rotation}deg)`, transition: rotation === 0 ? undefined : 'transform 3s cubic-bezier(.16,1,.3,1)' }}>
          <defs>
            {gradient('rim', [[0, '#2c3442'], [.21, '#667281'], [.39, '#222b39'], [.72, '#101722'], [1, '#323c49']])}
            {gradient('stud', [[0, '#fff9db'], [.38, '#b3c4d2'], [1, '#364656']])}
            {gradient('hub', [[0, '#f8f6df'], [.24, '#a5b0b6'], [.47, '#586471'], [.79, '#121d2c'], [1, '#96a4ad']])}
            {palette.map(([a, b, c], i) => gradient(`c${i}`, [[0, a], [.6, b], [1, c]]))}
            <radialGradient id={`${id}-gloss`} cx=".39" cy=".32" r=".7">
              <stop stopColor="#fff" stopOpacity=".20" />
              <stop offset=".59" stopColor="#fff" stopOpacity="0" />
              <stop offset=".88" stopColor="#101210" stopOpacity=".02" />
              <stop offset="1" stopColor="#101210" stopOpacity=".30" />
            </radialGradient>
          </defs>
          <circle cx="160" cy="162" r="152" fill="#111a24" />
          <circle cx="160" cy="159" r="152" fill={paint('rim')} stroke="#5d6874" />
          <circle cx="160" cy="159" r="149.5" fill="none" stroke="#96a6b0" strokeOpacity=".52" />
          <circle cx="160" cy="160" r="133" fill="#101722" stroke="#9eacb4" strokeOpacity=".55" strokeWidth="1.5" />
          {slices.map(({ title, d, tx, ty, read, size, lines }, i) => (
            <g key={i}>
              <title>{title}</title>
              <path d={d} fill={paint(`c${i}`)} stroke="#162130" strokeWidth="1.25" />
              <text transform={`translate(${tx} ${ty}) rotate(${read})`} fontSize={size} textAnchor="middle" fill={palette[i]![3]}>
                {lines.map((line, j) => <tspan key={j} x="0" y={(j - (lines.length - 1) / 2) * size * 1.09 + 3}>{line}</tspan>)}
              </text>
            </g>
          ))}
          <circle cx="160" cy="160" r="130.4" fill={paint('gloss')} />
          <circle cx="160" cy="160" r="131" fill="none" stroke="#121b24" strokeWidth="1.6" />
          {Array.from({ length: 28 }, (_, i) => {
            const [cx, cy] = point(143, i / 28);
            return <g key={i}><circle cx={cx} cy={cy} r="3.1" fill="#121d28" /><circle cx={cx} cy={cy} r="2.35" fill={paint('stud')} /></g>;
          })}
          <circle cx="160" cy="162" r="25" fill="#07101b" />
          <circle cx="160" cy="160" r="24" fill={paint('hub')} stroke="#142231" strokeWidth="1.3" />
          <circle cx="160" cy="160" r="18.5" fill="#222e40" stroke="#abb99f" strokeOpacity=".75" />
          <circle cx="160" cy="160" r="14.7" fill={paint('c0')} stroke="#142231" strokeWidth="1.2" />
          <path d="M160 150Q160 160 170 160Q160 160 160 170Q160 160 150 160Q160 160 160 150Z" fill="#233129" />
        </svg>
      </div>
      <ul className="hp-setup-wheel-odds">
        {slices.map(({ title, percent }, i) => <li key={i}>{title} · {percent}%</li>)}
      </ul>
    </section>
  );
}
