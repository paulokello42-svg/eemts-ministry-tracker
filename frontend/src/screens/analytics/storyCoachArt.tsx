/**
 * EE Story Coach illustrations (6.11.1): one scene per guide, drawn as one set.
 *
 * - One figure style (rounded bodies, simple faces), one line weight, flat shapes.
 * - Colours come only from CSS classes (`sc-*`, styles.css), which map to brand tokens and have
 *   dark-mode values, so the art never shows a bright block on the dark card.
 * - No text inside the art: captions ("Do" / "Avoid") are HTML, so they translate and meet 12px.
 * - Single scenes are 16:9 (320×180); photo and video guides show a Do / Avoid pair (160×120 each).
 */
import { useId, type ReactNode } from 'react';
import { Icon } from '../../components/Icon';
import { tr, useLocaleVersion } from '../../i18n';

export type CoachArtId =
	| 'spot_one'
	| 'trainee_salvation'
	| 'assurance'
	| 'ojt_walk'
	| 'church_sends'
	| 'multiply_tree'
	| 'home_fruit'
	| 'debrief_huddle'
	| 'gentle_listen'
	| 'key_question'
	| 'own_words'
	| 'gen_chain'
	| 'child_level'
	| 'warm_silence'
	| 'own_voice'
	| 'story_arc'
	| 'details'
	| 'watermark'
	| 'lighting'
	| 'wall_distance'
	| 'framing'
	| 'eye_level'
	| 'motion'
	| 'audio'
	| 'steady'
	| 'short_clip'
	| 'consent_choices'
	| 'privacy'
	| 'context_notes';

type Tone = 'blue' | 'lblue' | 'green' | 'gold' | 'muted' | 'tan' | 'device';
type Pose = 'stand' | 'up' | 'reach' | 'hold' | 'kneel' | 'sit' | 'down';

/* ------------------------------------------------------------------ primitives */

function Person({
	x,
	y,
	h = 56,
	tone = 'blue',
	pose = 'stand',
	dir = 1,
	face = true,
	back = false,
	silhouette = false,
}: {
	/** Feet centre on the ground. */
	x: number;
	y: number;
	h?: number;
	tone?: Tone;
	pose?: Pose;
	/** Facing: 1 = right, -1 = left. */
	dir?: 1 | -1;
	face?: boolean;
	/** Seen from behind: hair instead of a face. */
	back?: boolean;
	/** Backlit: the whole figure in shadow. */
	silhouette?: boolean;
}) {
	const scale = pose === 'kneel' ? 0.74 : pose === 'sit' ? 0.82 : 1;
	const hh = h * scale;
	const r = h * 0.14;
	const baseY = pose === 'sit' ? y - h * 0.3 : y;
	const headDrop = pose === 'down' ? r * 0.55 : 0;
	const headX = x + (pose === 'down' ? dir * r * 0.35 : 0);
	const headY = baseY - hh + r + headDrop;
	const bw = h * 0.44;
	const top = baseY - hh + 2 * r + h * 0.04;
	const rr = bw / 2;
	const body = `M${x - rr},${baseY} L${x - rr},${top + rr} A${rr},${rr} 0 0 1 ${x + rr},${top + rr} L${x + rr},${baseY} Z`;
	const fill = silhouette ? 'sc-shadow' : `sc-${tone}`;
	const arm = silhouette ? 'sc-s-shadow' : `sc-s-${tone}`;
	const aw = h * 0.1;
	const sh = top + h * 0.09;
	const parts: ReactNode[] = [];

	if (pose === 'sit') {
		// Thigh forward, shin down to the floor.
		parts.push(<rect key="th" className={fill} x={dir === 1 ? x - rr * 0.6 : x - h * 0.42} y={baseY - h * 0.1} width={h * 0.42 + rr * 0.6} height={h * 0.16} rx={h * 0.08} />);
		parts.push(<rect key="sn" className={fill} x={x + dir * h * 0.36 - h * 0.075} y={baseY - h * 0.02} width={h * 0.15} height={y - baseY + h * 0.02} rx={h * 0.06} />);
	}
	if (pose === 'kneel') {
		parts.push(<rect key="kn" className={fill} x={dir === 1 ? x : x - h * 0.36} y={y - h * 0.14} width={h * 0.36} height={h * 0.14} rx={h * 0.07} />);
	}
	parts.push(<path key="b" className={fill} d={body} />);
	if (pose === 'up') {
		parts.push(<line key="a1" className={arm} strokeWidth={aw} x1={x - rr * 0.7} y1={sh} x2={x - rr * 1.55} y2={top - h * 0.24} />);
		parts.push(<line key="a2" className={arm} strokeWidth={aw} x1={x + rr * 0.7} y1={sh} x2={x + rr * 1.55} y2={top - h * 0.24} />);
	} else if (pose === 'reach') {
		parts.push(<line key="a" className={arm} strokeWidth={aw} x1={x + dir * rr * 0.6} y1={sh} x2={x + dir * h * 0.52} y2={sh - h * 0.05} />);
	} else if (pose === 'hold') {
		parts.push(<line key="a" className={arm} strokeWidth={aw} x1={x + dir * rr * 0.6} y1={sh} x2={x + dir * h * 0.4} y2={sh - h * 0.02} />);
	}
	parts.push(<circle key="h" className={silhouette ? 'sc-shadow' : back ? 'sc-hair' : 'sc-skin'} cx={headX} cy={headY} r={r} />);
	if (back && !silhouette) {
		parts.push(<path key="hr" className="sc-skin" d={`M${headX - r * 0.5},${headY + r * 0.86} Q${headX},${headY + r * 1.15} ${headX + r * 0.5},${headY + r * 0.86} L${headX + r * 0.4},${headY + r * 1.2} L${headX - r * 0.4},${headY + r * 1.2} Z`} />);
	}
	if (face && !back && !silhouette && h >= 36) {
		const ex = r * 0.36;
		const off = dir * r * 0.18;
		parts.push(<circle key="e1" className="sc-eye" cx={headX - ex + off} cy={headY - r * 0.08} r={Math.max(1, r * 0.11)} />);
		parts.push(<circle key="e2" className="sc-eye" cx={headX + ex + off} cy={headY - r * 0.08} r={Math.max(1, r * 0.11)} />);
		if (h >= 48 && pose !== 'down') {
			parts.push(<path key="m" className="sc-s-eye" strokeWidth={1.3} d={`M${headX - r * 0.3 + off},${headY + r * 0.32} Q${headX + off},${headY + r * 0.56} ${headX + r * 0.3 + off},${headY + r * 0.32}`} />);
		}
	}
	return <g>{parts}</g>;
}

function Phone({ x, y, w = 12, h = 20, rot = 0, landscape = false }: { x: number; y: number; w?: number; h?: number; rot?: number; landscape?: boolean }) {
	const W = landscape ? h : w;
	const H = landscape ? w : h;
	return (
		<g transform={`rotate(${rot} ${x} ${y})`}>
			<rect className="sc-device" x={x - W / 2} y={y - H / 2} width={W} height={H} rx={2.5} />
			<rect className="sc-screen" x={x - W / 2 + 1.6} y={y - H / 2 + 1.6} width={W - 3.2} height={H - 3.2} rx={1.4} />
		</g>
	);
}

function Arrow({ x1, y1, x2, y2, tone = 'line', w = 2.5, dash = false }: { x1: number; y1: number; x2: number; y2: number; tone?: string; w?: number; dash?: boolean }) {
	const a = Math.atan2(y2 - y1, x2 - x1);
	const L = 7;
	const p1 = `${x2 - L * Math.cos(a - 0.5)},${y2 - L * Math.sin(a - 0.5)}`;
	const p2 = `${x2 - L * Math.cos(a + 0.5)},${y2 - L * Math.sin(a + 0.5)}`;
	return (
		<g>
			<line className={`sc-s-${tone}`} strokeWidth={w} x1={x1} y1={y1} x2={x2} y2={y2} strokeDasharray={dash ? '5 5' : undefined} />
			<polyline className={`sc-s-${tone}`} strokeWidth={w} points={`${p1} ${x2},${y2} ${p2}`} />
		</g>
	);
}

function Bubble({ x, y, w, h, tail = 'left', children }: { x: number; y: number; w: number; h: number; tail?: 'left' | 'right'; children?: ReactNode }) {
	const tx = tail === 'left' ? x + w * 0.22 : x + w * 0.78;
	const td = tail === 'left' ? -8 : 8;
	return (
		<g>
			<path className="sc-surface sc-s-soft" strokeWidth={1.5} d={`M${tx - 6},${y + h - 0.5} L${tx + td},${y + h + 9} L${tx + 6},${y + h - 0.5}`} />
			<rect className="sc-surface sc-s-soft" strokeWidth={1.5} x={x} y={y} width={w} height={h} rx={Math.min(10, h / 2)} />
			<rect className="sc-surface" x={tx - 5} y={y + h - 3} width={10} height={4} />
			{children}
		</g>
	);
}

function Dots({ x, y, gap = 8, r = 2.4, tone = 'line' }: { x: number; y: number; gap?: number; r?: number; tone?: string }) {
	return (
		<g className={`sc-${tone}`}>
			<circle cx={x - gap} cy={y} r={r} />
			<circle cx={x} cy={y} r={r} />
			<circle cx={x + gap} cy={y} r={r} />
		</g>
	);
}

function Lines({ x, y, w, n = 3, gap = 7, tone = 'soft' }: { x: number; y: number; w: number; n?: number; gap?: number; tone?: string }) {
	return (
		<g>
			{Array.from({ length: n }, (_, i) => (
				<line key={i} className={`sc-s-${tone}`} strokeWidth={2.4} x1={x} y1={y + i * gap} x2={x + (i === n - 1 ? w * 0.6 : w)} y2={y + i * gap} />
			))}
		</g>
	);
}

function Heart({ x, y, s = 1, tone = 'gold' }: { x: number; y: number; s?: number; tone?: string }) {
	return <path className={`sc-${tone}`} transform={`translate(${x} ${y}) scale(${s})`} d="M0,7 C-11,-1 -7,-10 0,-5 C7,-10 11,-1 0,7 Z" />;
}

function House({ x, y, w = 60, h = 44, roof = 'lblue', door = true, cross = false }: { x: number; y: number; w?: number; h?: number; roof?: Tone; door?: boolean; cross?: boolean }) {
	const rh = h * 0.55;
	return (
		<g>
			<rect className="sc-surface sc-s-soft" strokeWidth={1.5} x={x} y={y - h} width={w} height={h} />
			<path className={`sc-${roof}`} d={`M${x - 6},${y - h + 1} L${x + w / 2},${y - h - rh} L${x + w + 6},${y - h + 1} Z`} />
			{door && <rect className="sc-tan" x={x + w / 2 - w * 0.12} y={y - h * 0.5} width={w * 0.24} height={h * 0.5} rx={2} />}
			{cross && (
				<g className="sc-s-gold">
					<line strokeWidth={3} x1={x + w / 2} y1={y - h - rh - 16} x2={x + w / 2} y2={y - h - rh - 2} />
					<line strokeWidth={3} x1={x + w / 2 - 5} y1={y - h - rh - 11} x2={x + w / 2 + 5} y2={y - h - rh - 11} />
				</g>
			)}
		</g>
	);
}

function Sun({ x, y, r = 14 }: { x: number; y: number; r?: number }) {
	return (
		<g>
			<circle className="sc-glow" cx={x} cy={y} r={r * 2} />
			<circle className="sc-gold" cx={x} cy={y} r={r} />
		</g>
	);
}

function Win({ x, y, w = 34, h = 44, rays = 0 }: { x: number; y: number; w?: number; h?: number; rays?: 1 | -1 | 0 }) {
	return (
		<g>
			{rays !== 0 &&
				[0.25, 0.5, 0.75].map((f) => (
					<line key={f} className="sc-s-gold" strokeWidth={2} strokeDasharray="4 5" x1={rays === 1 ? x + w : x} y1={y + h * f} x2={rays === 1 ? x + w + 46 : x - 46} y2={y + h * f + 10} />
				))}
			<rect className="sc-light sc-s-soft" strokeWidth={2} x={x} y={y} width={w} height={h} rx={2} />
			<line className="sc-s-soft" strokeWidth={2} x1={x + w / 2} y1={y} x2={x + w / 2} y2={y + h} />
			<line className="sc-s-soft" strokeWidth={2} x1={x} y1={y + h / 2} x2={x + w} y2={y + h / 2} />
		</g>
	);
}

function Book({ x, y, w = 18, h = 13 }: { x: number; y: number; w?: number; h?: number }) {
	return (
		<g>
			<rect className="sc-blue" x={x - w / 2} y={y - h / 2} width={w} height={h} rx={1.5} />
			<line className="sc-s-gold" strokeWidth={1.6} x1={x} y1={y - h / 2 + 2} x2={x} y2={y + h / 2 - 2} />
		</g>
	);
}

function Scene({ w, h, ground = true, children }: { w: number; h: number; ground?: boolean; children: ReactNode }) {
	const gy = h - Math.round(h / 6);
	// Single scenes bleed past their edges (the svg has overflow: visible), so on a wide card the
	// background and ground run to the card's sides while the drawing stays a readable size.
	const bleed = w === 320 ? 1000 : 0;
	return (
		<>
			<rect className="sc-bg" x={-bleed} y={0} width={w + 2 * bleed} height={h} />
			{ground && <rect className="sc-ground" x={-bleed} y={gy} width={w + 2 * bleed} height={h - gy} />}
			{children}
		</>
	);
}

/* ------------------------------------------------------------------ single scenes (320 × 180, ground at 150) */

const G = 150;

function single(id: CoachArtId, uid: string): ReactNode {
	switch (id) {
		case 'spot_one':
			return (
				<Scene w={320} h={180}>
					<path className="sc-glow" d="M206,0 L246,0 L262,150 L190,150 Z" />
					{[34, 70, 106, 142, 178, 270, 300].map((px, i) => (
						<Person key={px} x={px} y={G} h={44 + (i % 3) * 4} tone="muted" face={false} />
					))}
					<Person x={226} y={G} h={58} tone="gold" />
					<Heart x={226} y={70} s={0.9} tone="gold" />
				</Scene>
			);
		case 'trainee_salvation':
			return (
				<Scene w={320} h={180}>
					<path className="sc-ground" d="M60,44 a14,14 0 0 1 26,-6 a12,12 0 0 1 22,6 a10,10 0 0 1 -2,20 h-44 a10,10 0 0 1 -2,-20 Z" />
					<Person x={84} y={G} h={60} tone="muted" pose="down" />
					<Arrow x1={130} y1={110} x2={188} y2={110} tone="gold" w={3} />
					<Sun x={240} y={58} r={12} />
					<Person x={240} y={G} h={64} tone="blue" pose="up" />
				</Scene>
			);
		case 'assurance':
			return (
				<Scene w={320} h={180}>
					<Person x={78} y={G} h={60} tone="muted" pose="down" />
					<rect className="sc-tan" x={64} y={80} width={36} height={14} rx={2} />
					<rect className="sc-tan" x={68} y={66} width={30} height={14} rx={2} />
					<rect className="sc-tan" x={72} y={52} width={24} height={14} rx={2} />
					<Arrow x1={128} y1={105} x2={186} y2={105} tone="gold" w={3} />
					<circle className="sc-glow" cx={252} cy={84} r={34} />
					<Person x={236} y={G} h={62} tone="blue" pose="hold" dir={1} />
					<rect className="sc-gold" x={254} y={86} width={22} height={18} rx={2} />
					<line className="sc-s-surface" strokeWidth={2.5} x1={265} y1={86} x2={265} y2={104} />
					<line className="sc-s-surface" strokeWidth={2.5} x1={254} y1={95} x2={276} y2={95} />
				</Scene>
			);
		case 'ojt_walk':
			return (
				<Scene w={320} h={180}>
					<line className="sc-s-soft" strokeWidth={3} strokeDasharray="6 7" x1={20} y1={G + 12} x2={236} y2={G + 12} />
					<House x={236} y={G} w={64} h={52} />
					<Person x={92} y={G} h={66} tone="blue" dir={1} />
					<Person x={136} y={G} h={52} tone="lblue" dir={1} />
					<line className="sc-s-blue" strokeWidth={6.6} x1={102} y1={112} x2={128} y2={119} />
					<Heart x={190} y={76} s={0.8} tone="gold" />
				</Scene>
			);
		case 'church_sends':
			return (
				<Scene w={320} h={180}>
					<House x={130} y={G} w={60} h={46} roof="blue" cross />
					<Arrow x1={124} y1={118} x2={74} y2={104} tone="gold" />
					<Arrow x1={196} y1={118} x2={246} y2={104} tone="gold" />
					<Arrow x1={124} y1={140} x2={84} y2={146} tone="gold" />
					<Arrow x1={196} y1={140} x2={236} y2={146} tone="gold" />
					<Person x={38} y={G} h={46} tone="lblue" />
					<Person x={62} y={G} h={40} tone="green" />
					<Person x={258} y={G} h={40} tone="green" />
					<Person x={284} y={G} h={46} tone="lblue" />
				</Scene>
			);
		case 'multiply_tree': {
			const col = [{ x: 42, ys: [100], t: 'gold' as Tone, h: 46 }, { x: 128, ys: [64, 136], t: 'blue' as Tone, h: 34 }, { x: 206, ys: [44, 84, 116, 156], t: 'lblue' as Tone, h: 26 }];
			return (
				<Scene w={320} h={180} ground={false}>
					<Arrow x1={64} y1={92} x2={108} y2={68} tone="soft" />
					<Arrow x1={64} y1={102} x2={108} y2={130} tone="soft" />
					<Arrow x1={146} y1={58} x2={190} y2={44} tone="soft" />
					<Arrow x1={146} y1={66} x2={190} y2={82} tone="soft" />
					<Arrow x1={146} y1={130} x2={190} y2={114} tone="soft" />
					<Arrow x1={146} y1={138} x2={190} y2={152} tone="soft" />
					{col.map((c) => c.ys.map((yy) => <Person key={`${c.x}-${yy}`} x={c.x} y={yy + c.h / 2} h={c.h} tone={c.t} face={c.h >= 36} />))}
					{[30, 58, 86, 114, 142, 170].map((yy, i) => (
						<g key={yy}>
							<line className="sc-s-soft" strokeWidth={2} x1={224} y1={[44, 84, 116, 156][Math.min(3, Math.floor(i / 1.5))]} x2={262} y2={yy} strokeDasharray="3 4" />
							<circle className="sc-green" cx={272} cy={yy} r={7} />
						</g>
					))}
					<Dots x={300} y={104} gap={6} r={2.2} tone="green" />
				</Scene>
			);
		}
		case 'home_fruit':
			return (
				<Scene w={320} h={180}>
					<rect className="sc-surface sc-s-soft" strokeWidth={1.5} x={56} y={64} width={150} height={86} />
					<path className="sc-lblue" d="M44,66 L131,18 L218,66 Z" />
					<rect className="sc-tan" x={92} y={120} width={78} height={8} rx={3} />
					<Person x={84} y={G} h={56} tone="blue" pose="sit" dir={1} />
					<Person x={178} y={G} h={56} tone="green" pose="sit" dir={-1} />
					<Person x={131} y={G - 22} h={34} tone="gold" face />
					<Heart x={131} y={92} s={0.9} tone="gold" />
					<House x={250} y={G} w={46} h={34} roof="green" />
					<path className="sc-s-gold" strokeWidth={2.5} strokeDasharray="4 5" d="M214,88 Q236,72 258,92" />
					<Heart x={273} y={86} s={0.6} tone="gold" />
				</Scene>
			);
		case 'debrief_huddle':
			return (
				<Scene w={320} h={180}>
					<House x={244} y={G} w={56} h={44} />
					<Person x={74} y={G} h={58} tone="blue" dir={1} />
					<Person x={124} y={G} h={52} tone="gold" pose="up" />
					<Person x={174} y={G} h={58} tone="lblue" dir={-1} />
					<Bubble x={30} y={18} w={58} h={28} tail="right">
						<Dots x={59} y={32} />
					</Bubble>
					<Bubble x={150} y={14} w={70} h={30} tail="left">
						<Lines x={162} y={24} w={46} n={2} gap={8} />
					</Bubble>
				</Scene>
			);
		case 'gentle_listen':
			return (
				<Scene w={320} h={180}>
					<rect className="sc-tan" x={146} y={118} width={28} height={6} rx={2} />
					<rect className="sc-tan" x={157} y={124} width={6} height={26} />
					<rect className="sc-gold" x={154} y={108} width={12} height={10} rx={2} />
					<Person x={96} y={G} h={62} tone="lblue" pose="sit" dir={1} />
					<Person x={226} y={G} h={62} tone="blue" pose="sit" dir={-1} />
					<Bubble x={52} y={20} w={74} h={34} tail="right">
						<path className="sc-muted" d="M74,44 a8,8 0 0 1 12,-6 a7,7 0 0 1 13,3 a6,6 0 0 1 -1,12 h-22 a5,5 0 0 1 -2,-9 Z" />
					</Bubble>
					<Heart x={226} y={58} s={0.75} tone="gold" />
				</Scene>
			);
		case 'key_question':
			return (
				<Scene w={320} h={180}>
					<Person x={70} y={G} h={62} tone="blue" pose="reach" dir={1} />
					<g className="sc-gold">
						<circle cx={112} cy={84} r={8} />
						<rect x={118} y={81} width={34} height={6} rx={2} />
						<rect x={140} y={87} width={5} height={8} />
						<rect x={148} y={87} width={4} height={6} />
					</g>
					<circle className="sc-glow" cx={226} cy={92} r={46} />
					<path className="sc-blue" transform="translate(226 96) scale(4.2)" d="M0,7 C-11,-1 -7,-10 0,-5 C7,-10 11,-1 0,7 Z" />
					<circle className="sc-light" cx={226} cy={88} r={6} />
					<path className="sc-light" d="M222,92 L230,92 L232,108 L220,108 Z" />
				</Scene>
			);
		case 'own_words':
			return (
				<Scene w={320} h={180}>
					<Person x={92} y={G} h={66} tone="lblue" pose="up" />
					<Bubble x={24} y={10} w={136} h={44} tail="right">
						<Lines x={38} y={24} w={108} n={3} gap={8} />
					</Bubble>
					<Person x={238} y={G} h={62} tone="blue" pose="hold" dir={-1} />
					<rect className="sc-surface sc-s-soft" strokeWidth={1.5} x={196} y={90} width={24} height={30} rx={2} />
					<Lines x={200} y={98} w={16} n={3} gap={6} />
					<line className="sc-s-gold" strokeWidth={3} x1={224} y1={88} x2={212} y2={112} />
				</Scene>
			);
		case 'gen_chain': {
			const xs = [44, 122, 200, 278];
			const tones: Tone[] = ['gold', 'blue', 'lblue', 'green'];
			return (
				<Scene w={320} h={180}>
					{xs.slice(0, 3).map((px) => (
						<Arrow key={px} x1={px + 20} y1={118} x2={px + 58} y2={118} tone="soft" />
					))}
					{xs.map((px, i) => (
						<Person key={px} x={px} y={G} h={56 - i * 4} tone={tones[i]} />
					))}
					{xs.slice(0, 3).map((px) => (
						<Bubble key={px} x={px + 16} y={26} w={46} h={26} tail="left">
							<Dots x={px + 39} y={39} gap={7} r={2.2} />
						</Bubble>
					))}
				</Scene>
			);
		}
		case 'child_level':
			return (
				<Scene w={320} h={180}>
					<Person x={118} y={G} h={74} tone="blue" pose="kneel" dir={1} />
					<Person x={204} y={G} h={52} tone="gold" dir={-1} />
					<line className="sc-s-gold" strokeWidth={2} strokeDasharray="4 5" x1={126} y1={103} x2={198} y2={109} />
					<Bubble x={70} y={22} w={64} h={30} tail="right">
						<Dots x={102} y={37} />
					</Bubble>
					<Heart x={236} y={70} s={0.7} tone="gold" />
				</Scene>
			);
		case 'warm_silence':
			return (
				<Scene w={320} h={180}>
					<Person x={88} y={G} h={62} tone="blue" pose="sit" dir={1} />
					<Person x={232} y={G} h={62} tone="lblue" pose="sit" dir={-1} />
					<g transform="translate(160 86)">
						<path className="sc-surface sc-s-soft" strokeWidth={2} d="M-14,-24 H14 L2,0 L14,24 H-14 L-2,0 Z" />
						<path className="sc-gold" d="M-8,-18 H8 L1,-6 H-1 Z" />
						<path className="sc-gold" d="M-10,22 H10 L2,12 H-2 Z" />
						<line className="sc-s-soft" strokeWidth={3} x1={-18} y1={-26} x2={18} y2={-26} />
						<line className="sc-s-soft" strokeWidth={3} x1={-18} y1={26} x2={18} y2={26} />
					</g>
					<Bubble x={196} y={18} w={58} h={28} tail="right">
						<Dots x={225} y={32} tone="soft" />
					</Bubble>
				</Scene>
			);
		case 'own_voice':
			return (
				<Scene w={320} h={180}>
					<Person x={104} y={G} h={68} tone="blue" pose="hold" dir={1} />
					<Phone x={140} y={92} w={16} h={28} />
					<g className="sc-s-gold" strokeWidth={3}>
						<path d="M158,80 q8,12 0,24" />
						<path d="M166,74 q12,18 0,36" />
					</g>
					<rect className="sc-surface sc-s-soft" strokeWidth={1.5} x={198} y={54} width={82} height={90} rx={4} />
					<Lines x={210} y={70} w={58} n={5} gap={12} tone="line" />
					<Heart x={254} y={44} s={0.9} tone="gold" />
				</Scene>
			);
		case 'story_arc':
			return (
				<Scene w={320} h={180}>
					<path className="sc-s-soft" strokeWidth={4} d="M26,140 C96,140 120,120 160,92 S240,40 300,36" strokeDasharray="1 9" />
					<Person x={52} y={G} h={46} tone="muted" pose="down" />
					<circle className="sc-glow" cx={160} cy={92} r={26} />
					<circle className="sc-gold" cx={160} cy={92} r={10} />
					<Person x={262} y={G} h={60} tone="blue" pose="up" />
					<Sun x={298} y={30} r={9} />
				</Scene>
			);
		case 'details': {
			const clip = `${uid}-lens`;
			return (
				<Scene w={320} h={180}>
					<defs>
						<clipPath id={clip}>
							<circle cx={178} cy={86} r={52} />
						</clipPath>
					</defs>
					{[40, 74, 108, 250, 284].map((px) => (
						<Person key={px} x={px} y={G} h={42} tone="muted" face={false} />
					))}
					<circle className="sc-surface" cx={178} cy={86} r={52} />
					<g clipPath={`url(#${clip})`}>
						<Person x={178} y={168} h={120} tone="lblue" />
						<path className="sc-lblue" d="M196,52 q4,8 0,10 q-4,-2 0,-10 Z" />
					</g>
					<circle className="sc-s-line" strokeWidth={5} cx={178} cy={86} r={52} />
					<line className="sc-s-line" strokeWidth={9} x1={216} y1={124} x2={244} y2={152} />
				</Scene>
			);
		}
		case 'consent_choices':
			return (
				<Scene w={320} h={180} ground={false}>
					<rect className="sc-surface sc-s-soft" strokeWidth={1.5} x={40} y={24} width={150} height={132} rx={10} />
					{[
						{ y: 52, cls: 'sc-do', mark: 'M-5,0 L-1,4 L6,-4' },
						{ y: 90, cls: 'sc-danger', mark: 'M-4,-4 L4,4 M4,-4 L-4,4' },
						{ y: 128, cls: 'sc-gold', mark: '' },
					].map((row) => (
						<g key={row.y}>
							<circle className={row.cls} cx={66} cy={row.y} r={11} />
							{row.mark ? (
								<path className="sc-s-surface" strokeWidth={2.6} transform={`translate(66 ${row.y})`} d={row.mark} />
							) : (
								<path className="sc-surface" d={`M66,${row.y - 7} A7,7 0 0 1 66,${row.y + 7} Z`} />
							)}
							<line className="sc-s-soft" strokeWidth={3} x1={86} y1={row.y} x2={168} y2={row.y} />
						</g>
					))}
					<Arrow x1={198} y1={90} x2={226} y2={90} tone="soft" />
					<path className="sc-blue" d="M262,40 L296,52 V88 C296,112 280,128 262,138 C244,128 228,112 228,88 V52 Z" />
					<path className="sc-s-surface" strokeWidth={4} d="M248,90 L259,101 L278,80" />
				</Scene>
			);
		case 'context_notes':
			return (
				<Scene w={320} h={180} ground={false}>
					<rect className="sc-surface sc-s-soft" strokeWidth={1.5} x={44} y={30} width={130} height={122} rx={6} />
					<rect className="sc-gold" x={84} y={22} width={50} height={14} rx={4} />
					<Lines x={62} y={58} w={94} n={4} gap={18} tone="line" />
					<path className="sc-blue" d="M238,34 L276,48 V88 C276,114 258,132 238,142 C218,132 200,114 200,88 V48 Z" />
					<rect className="sc-surface" x={224} y={84} width={28} height={24} rx={4} />
					<path className="sc-s-surface" strokeWidth={4} d="M230,84 V76 a8,8 0 0 1 16,0 V84" />
					<circle className="sc-blue" cx={238} cy={96} r={3.5} />
				</Scene>
			);
		default:
			return null;
	}
}

/* ------------------------------------------------------------------ Do / Avoid pairs (160 × 120 each, ground at 100) */

const PG = 100;

function pair(id: CoachArtId, side: 'do' | 'avoid'): ReactNode {
	const ok = side === 'do';
	switch (id) {
		case 'watermark':
			return (
				<Scene w={160} h={120} ground={false}>
					<rect className="sc-surface sc-s-soft" strokeWidth={1.5} x={24} y={14} width={112} height={92} rx={6} />
					<rect className="sc-light" x={30} y={20} width={100} height={60} rx={3} />
					<rect className="sc-ground" x={30} y={70} width={100} height={30} rx={3} />
					<Person x={80} y={98} h={58} tone="blue" />
					{!ok && (
						<g>
							<rect className="sc-device" x={92} y={84} width={36} height={12} rx={2} />
							<rect className="sc-device" x={34} y={24} width={28} height={9} rx={2} />
							<line className="sc-s-surface" strokeWidth={2} x1={96} y1={90} x2={122} y2={90} />
						</g>
					)}
				</Scene>
			);
		case 'lighting':
			return ok ? (
				<Scene w={160} h={120}>
					<Win x={6} y={22} w={24} h={36} rays={1} />
					<Person x={50} y={PG} h={52} tone="lblue" pose="hold" dir={1} face={false} back />
					<Phone x={72} y={62} />
					<circle className="sc-glow" cx={124} cy={52} r={22} />
					<Person x={124} y={PG} h={56} tone="blue" dir={-1} />
				</Scene>
			) : (
				<Scene w={160} h={120}>
					<Person x={36} y={PG} h={52} tone="lblue" pose="hold" dir={1} face={false} back />
					<Phone x={58} y={62} />
					<rect className="sc-glow" x={96} y={14} width={58} height={70} rx={3} />
					<Win x={104} y={20} w={42} h={58} />
					<Person x={124} y={PG} h={56} tone="blue" silhouette />
				</Scene>
			);
		case 'wall_distance':
			return ok ? (
				<Scene w={160} h={120}>
					<rect className="sc-tan" x={142} y={8} width={14} height={92} />
					<Person x={100} y={PG} h={56} tone="blue" dir={-1} />
					<Arrow x1={112} y1={92} x2={138} y2={92} tone="gold" w={2} />
					<Arrow x1={130} y1={92} x2={112} y2={92} tone="gold" w={2} />
					<Person x={44} y={PG} h={52} tone="lblue" pose="hold" dir={1} face={false} back />
					<Phone x={66} y={62} />
				</Scene>
			) : (
				<Scene w={160} h={120}>
					<rect className="sc-tan" x={142} y={8} width={14} height={92} />
					<path className="sc-shadow-soft" d="M142,40 h-6 v60 h6 Z" />
					<Person x={128} y={PG} h={56} tone="blue" dir={-1} />
					<Person x={22} y={PG} h={48} tone="lblue" pose="hold" dir={1} face={false} back />
					<Phone x={42} y={64} />
					<path className="sc-s-danger" strokeWidth={2} strokeDasharray="3 4" d="M50,58 L104,44 M50,70 L104,84" />
				</Scene>
			);
		case 'framing':
			return ok ? (
				<Scene w={160} h={120} ground={false}>
					<rect className="sc-device" x={22} y={22} width={116} height={72} rx={8} />
					<rect className="sc-screen" x={28} y={28} width={104} height={60} rx={4} />
					<g className="sc-s-soft" strokeWidth={1}>
						<line x1={62.7} y1={28} x2={62.7} y2={88} />
						<line x1={97.3} y1={28} x2={97.3} y2={88} />
						<line x1={28} y1={48} x2={132} y2={48} />
						<line x1={28} y1={68} x2={132} y2={68} />
					</g>
					<Person x={97} y={88} h={50} tone="blue" />
					<circle className="sc-skin" cx={16} cy={60} r={9} />
					<circle className="sc-skin" cx={144} cy={60} r={9} />
				</Scene>
			) : (
				<Scene w={160} h={120} ground={false}>
					<g transform="rotate(-14 80 58)">
						<rect className="sc-device" x={22} y={22} width={116} height={72} rx={8} />
						<rect className="sc-screen" x={28} y={28} width={104} height={60} rx={4} />
						<Person x={124} y={88} h={50} tone="blue" />
						<circle className="sc-smudge" cx={58} cy={52} r={16} />
					</g>
					<circle className="sc-skin" cx={148} cy={84} r={9} />
				</Scene>
			);
		case 'eye_level':
			return ok ? (
				<Scene w={160} h={120}>
					<Person x={46} y={PG} h={66} tone="lblue" pose="kneel" dir={1} face={false} back />
					<Phone x={72} y={66} />
					<line className="sc-s-gold" strokeWidth={2} strokeDasharray="4 4" x1={80} y1={66} x2={114} y2={66} />
					<Person x={124} y={PG} h={44} tone="gold" dir={-1} />
				</Scene>
			) : (
				<Scene w={160} h={120}>
					<Person x={40} y={PG} h={84} tone="lblue" pose="hold" dir={1} face={false} back />
					<Phone x={72} y={34} rot={30} />
					<line className="sc-s-danger" strokeWidth={2} strokeDasharray="4 4" x1={78} y1={42} x2={116} y2={66} />
					<Person x={124} y={PG} h={44} tone="gold" dir={-1} />
				</Scene>
			);
		case 'motion':
			return ok ? (
				<Scene w={160} h={120}>
					<rect className="sc-surface sc-s-soft" strokeWidth={1.5} x={60} y={20} width={44} height={40} rx={2} />
					<Lines x={66} y={30} w={30} n={3} gap={9} tone="line" />
					<line className="sc-s-line" strokeWidth={3} x1={70} y1={60} x2={64} y2={PG} />
					<line className="sc-s-line" strokeWidth={3} x1={94} y1={60} x2={100} y2={PG} />
					<Person x={36} y={PG} h={50} tone="blue" pose="reach" dir={1} />
					<Person x={128} y={PG} h={46} tone="green" dir={-1} />
					<Person x={148} y={PG + 4} h={36} tone="gold" dir={-1} />
				</Scene>
			) : (
				<Scene w={160} h={120}>
					<rect className="sc-tan" x={0} y={14} width={160} height={86} />
					{[28, 62, 96, 130].map((px) => (
						<Person key={px} x={px} y={PG} h={54} tone="muted" />
					))}
				</Scene>
			);
		case 'audio':
			return ok ? (
				<Scene w={160} h={120}>
					<path className="sc-tan" d="M0,8 H40 V100 H0 Z" />
					<Person x={70} y={PG} h={56} tone="blue" dir={1} />
					<Phone x={108} y={62} />
					<g className="sc-s-gold" strokeWidth={2}>
						<path d="M86,56 q5,6 0,12" />
					</g>
					<Person x={132} y={PG} h={46} tone="lblue" pose="hold" dir={-1} face={false} back />
				</Scene>
			) : (
				<Scene w={160} h={120}>
					<Person x={130} y={PG} h={52} tone="blue" dir={-1} />
					<g className="sc-s-danger" strokeWidth={2}>
						<path d="M112,52 q-8,10 0,20" />
						<path d="M104,46 q-12,16 0,32" />
						<path d="M96,40 q-16,22 0,44" />
					</g>
					<g className="sc-s-soft" strokeWidth={2.5}>
						<path d="M36,30 h30 q8,0 8,-6" />
						<path d="M30,40 h40" />
					</g>
					<Person x={22} y={PG} h={42} tone="lblue" pose="hold" dir={1} face={false} back />
					<Phone x={40} y={70} w={9} h={15} />
				</Scene>
			);
		case 'steady':
			return ok ? (
				<Scene w={160} h={120}>
					<Person x={56} y={PG} h={70} tone="lblue" dir={1} face={false} back />
					<line className="sc-s-lblue" strokeWidth={7} x1={62} y1={66} x2={82} y2={62} />
					<Phone x={88} y={54} w={14} h={24} />
					<Person x={130} y={PG} h={54} tone="blue" dir={-1} />
				</Scene>
			) : (
				<Scene w={160} h={120}>
					<Person x={56} y={PG} h={70} tone="lblue" pose="hold" dir={1} face={false} back />
					<Phone x={90} y={52} w={14} h={24} rot={-40} />
					<path className="sc-s-danger" strokeWidth={2.2} d="M78,30 q18,-8 28,10" />
					<polyline className="sc-s-danger" strokeWidth={2.2} points="100,36 106,40 108,33" />
					<g className="sc-s-soft" strokeWidth={2}>
						<line x1={22} y1={84} x2={36} y2={84} />
						<line x1={18} y1={92} x2={34} y2={92} />
					</g>
					<Person x={134} y={PG} h={54} tone="blue" dir={-1} />
				</Scene>
			);
		case 'short_clip':
			return (
				<Scene w={160} h={120} ground={false}>
					<circle className="sc-ground" cx={56} cy={60} r={30} />
					<path className={ok ? 'sc-do' : 'sc-danger'} d={ok ? 'M56,60 L56,30 A30,30 0 0 1 86,60 Z' : 'M56,60 L56,30 A30,30 0 1 1 55.9,30 Z'} />
					<circle className="sc-bg" cx={56} cy={60} r={18} />
					<rect className="sc-ground" x={100} y={88} width={48} height={8} rx={4} />
					<rect className={ok ? 'sc-do' : 'sc-danger'} x={100} y={88} width={ok ? 48 : 14} height={8} rx={4} />
					{ok ? <Arrow x1={124} y1={74} x2={124} y2={40} tone="do" w={4} /> : <Dots x={124} y={60} tone="danger" />}
				</Scene>
			);
		case 'privacy':
			return ok ? (
				<Scene w={160} h={120}>
					<Book x={112} y={72} w={34} h={24} />
					<circle className="sc-skin" cx={94} cy={80} r={6} />
					<circle className="sc-skin" cx={130} cy={80} r={6} />
					<Person x={56} y={PG + 22} h={110} tone="green" back face={false} />
				</Scene>
			) : (
				<Scene w={160} h={120}>
					<Person x={80} y={PG + 20} h={108} tone="gold" />
				</Scene>
			);
		default:
			return null;
	}
}

const PAIRS = new Set<CoachArtId>(['watermark', 'lighting', 'wall_distance', 'framing', 'eye_level', 'motion', 'audio', 'steady', 'short_clip', 'privacy']);

/** Plain descriptions for screen readers (the art itself has no text). */
const LABELS: Record<CoachArtId, string> = {
	spot_one: 'One person lit up in a crowd',
	trainee_salvation: 'A burdened trainee becomes a joyful believer',
	assurance: 'Heavy boxes of effort, then a gift received with open hands',
	ojt_walk: 'A mentor walks beside a trainee to a home visit',
	church_sends: 'A church sends its members out to the neighbourhood',
	multiply_tree: 'One leader equips two, who equip four, and more',
	home_fruit: 'A family around a table, and a neighbour’s home touched too',
	debrief_huddle: 'An OJT team talking together after a visit',
	gentle_listen: 'Two people seated, one listening warmly to the other',
	key_question: 'A key held out to unlock a heart',
	own_words: 'A person speaking freely while a listener writes it down',
	gen_chain: 'Four generations linked, with a question at each step',
	child_level: 'An adult kneeling to talk with a child at eye level',
	warm_silence: 'Two people seated with an hourglass between them',
	own_voice: 'A person speaking into a phone, and a page in their own words',
	story_arc: 'A path rising from a low point, through a turning point, to joy',
	details: 'A magnifying glass showing one face clearly in a crowd',
	watermark: 'A clean photo, and the same photo covered with date and brand stamps',
	lighting: 'Window behind the photographer lights the face; window behind the person makes a silhouette',
	wall_distance: 'Person standing away from the wall with the photographer close; person pressed to the wall photographed from far away',
	framing: 'Phone held level with the face on the grid; phone tilted with a smudged lens',
	eye_level: 'Photographer kneeling at a child’s eye level; photographer pointing the phone down at a child',
	motion: 'People gathered around a flipchart; a stiff line-up against a wall',
	audio: 'Phone close to the speaker in a quiet corner; phone far away with echo and wind',
	steady: 'Phone held still with braced arms; phone turned sideways while walking',
	short_clip: 'A short clip uploads; a long clip stalls',
	consent_choices: 'Yes, No and Conditional choices linked to a safeguarding shield',
	privacy: 'Photo of hands holding a Bible from behind; a close face-on portrait of a child',
	context_notes: 'A note of sharing conditions beside a locked shield',
};

export function StoryCoachArt({ id }: { id: CoachArtId }) {
	useLocaleVersion();
	const uid = useId().replace(/:/g, '');
	if (PAIRS.has(id)) {
		return (
			<div className="eemts-coach-art is-pair" role="img" aria-label={tr(LABELS[id])}>
				{(['do', 'avoid'] as const).map((side) => (
					<figure key={side} className={`eemts-coach-art-panel is-${side}`}>
						<svg viewBox="0 0 160 120" aria-hidden="true" focusable="false">
							{pair(id, side)}
						</svg>
						<figcaption className="eemts-coach-art-cap">
							<Icon name={side === 'do' ? 'check' : 'x'} className="eemts-icon-xs" />
							{side === 'do' ? tr('Do') : tr('Avoid')}
						</figcaption>
					</figure>
				))}
			</div>
		);
	}
	return (
		<div className="eemts-coach-art" role="img" aria-label={tr(LABELS[id])}>
			<svg viewBox="0 0 320 180" aria-hidden="true" focusable="false">
				{single(id, uid)}
			</svg>
		</div>
	);
}

/** Every art id, for the harness and tests. */
export const COACH_ART_IDS = Object.keys(LABELS) as CoachArtId[];
