import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
// Vite's own parser (Vite 8 runs on rolldown/oxc); TypeScript 7's JS package has no parser API.
import { parseAst } from 'rolldown/parseAst';
import { describe, expect, it } from 'vitest';
import config from '../../tailwind.config.js';

/**
 * React is moving off Bootstrap one step at a time (frontend/README.md, "Moving off Bootstrap").
 * This ratchet counts the Bootstrap class names left in each React source file: a count may only
 * fall, a new file starts at zero, and when a count falls the baseline must be lowered with it, so
 * the progress is recorded. Lower it with:
 *   UPDATE_BOOTSTRAP_BASELINE=1 npx vitest run frontend/tests/bootstrap-ratchet.test.ts
 */
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const srcDir = join(root, 'frontend/src');
const baselinePath = join(root, 'frontend/tests/bootstrap-baseline.json');

/** Bootstrap 5.3 class names (components and utilities) that React code still uses or could use. */
export const BOOTSTRAP_CLASS = new RegExp(
	'^(?:' +
		[
			'btn(?:-[a-z-]+)?',
			'd-(?:(?:sm|md|lg|xl|xxl)-)?(?:none|flex|inline-flex|block|inline-block|grid|inline|table|table-cell)',
			'flex-(?:(?:sm|md|lg|xl|xxl)-)?(?:wrap|nowrap|column|row|column-reverse|row-reverse|grow-[01]|shrink-[01]|fill)',
			'(?:align-items|align-self|align-content)-(?:(?:sm|md|lg|xl|xxl)-)?(?:start|end|center|baseline|stretch|between|around)',
			'justify-content-(?:(?:sm|md|lg|xl|xxl)-)?(?:start|end|center|between|around|evenly)',
			'(?:row-|column-)?gap-(?:(?:sm|md|lg|xl|xxl)-)?[0-5]',
			'[mp][tbsexy]?-(?:(?:sm|md|lg|xl|xxl)-)?(?:n?[0-5]|auto)',
			'g[xy]?-(?:(?:sm|md|lg|xl|xxl)-)?[0-5]',
			'row',
			'row-cols-(?:(?:sm|md|lg|xl|xxl)-)?(?:[1-6]|auto)',
			'col(?:-(?:sm|md|lg|xl|xxl))?(?:-(?:[1-9]|1[0-2]|auto))?',
			'offset-(?:(?:sm|md|lg|xl|xxl)-)?(?:[0-9]|1[01])',
			'(?:w|h)-(?:25|50|75|100|auto)',
			'm[wh]-100',
			'text-(?:(?:sm|md|lg|xl|xxl)-)?(?:start|end|center)',
			'text-(?:muted|danger|success|warning|info|white|dark|light|secondary|primary|body|body-secondary|nowrap|wrap|truncate|break|uppercase|lowercase|capitalize|reset)',
			'text-decoration-(?:none|underline|line-through)',
			'fw-(?:light|lighter|normal|medium|semibold|bold|bolder)',
			'fst-(?:italic|normal)',
			'fs-[1-6]',
			'small',
			'lead',
			'lh-(?:1|sm|base|lg)',
			'form-[a-z-]+',
			'input-group(?:-[a-z]+)?',
			'(?:in)?valid-(?:feedback|tooltip)',
			'is-(?:in)?valid',
			'was-validated',
			'table(?:-[a-z-]+)?',
			'badge',
			'bg-(?:primary|secondary|success|danger|warning|info|light|dark|white|transparent|body|opacity-[0-9]+)(?:-subtle)?',
			'border(?:-(?:0|top|end|bottom|start|[1-5]|primary|secondary|success|danger|warning|info|light|dark|white)(?:-0)?)?',
			'rounded(?:-(?:0|[1-5]|circle|pill|top|end|bottom|start))?',
			'shadow(?:-(?:sm|lg|none))?',
			'alert(?:-[a-z-]+)?',
			'modal(?:-[a-z-]+)?',
			'dropdown(?:-[a-z-]+)?',
			'nav(?:-[a-z-]+)?',
			'navbar(?:-[a-z-]+)?',
			'list-unstyled',
			'list-inline(?:-item)?',
			'list-group(?:-[a-z-]+)?',
			'card(?:-[a-z-]+)?',
			'spinner-(?:border|grow)(?:-sm)?',
			'visually-hidden(?:-focusable)?',
			'position-(?:static|relative|absolute|fixed|sticky)',
			'(?:top|bottom|start|end)-(?:0|50|100)',
			'translate-middle(?:-[xy])?',
			'overflow-(?:auto|hidden|visible|scroll|x-auto|y-auto)',
			'opacity-(?:0|25|50|75|100)',
			'float-(?:start|end|none)',
			'order-(?:(?:sm|md|lg|xl|xxl)-)?(?:[0-5]|first|last)',
			'placeholder(?:-glow|-wave|-[a-z]+)?',
			'progress(?:-bar(?:-[a-z]+)?|-stacked)?',
			'offcanvas(?:-[a-z-]+)?',
			'fade',
			'show',
			'collapse',
			'collapsing',
			'ratio(?:-[0-9x]+)?',
			'img-fluid',
			'user-select-(?:none|all|auto)',
			'pe-(?:none|auto)',
			'[vh]stack',
			'vr',
			'container(?:-fluid|-(?:sm|md|lg|xl|xxl))?',
			'clearfix',
			'stretched-link',
			'tooltip(?:-[a-z]+)?',
			'popover(?:-[a-z]+)?',
			'accordion(?:-[a-z]+)?',
			'pagination(?:-[a-z]+)?',
			'page-(?:item|link)',
			'breadcrumb(?:-item)?',
			'toast(?:-[a-z]+)?',
		].join('|') +
		')$',
);

function sourceFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const p = join(dir, name);
		return statSync(p).isDirectory() ? sourceFiles(p) : /\.tsx?$/.test(name) && !name.endsWith('.d.ts') ? [p] : [];
	});
}

type AstNode = { type?: string; value?: unknown; [key: string]: unknown };

/** JSX attributes whose values are never class names (role="alert" is not the .alert class). */
const NOT_CLASS_ATTR = /^(?:role|type|aria-.+|data-.+|id|name|href|title|placeholder|alt|lang|dir|autoComplete|inputMode)$/;

/** Text of every string literal and template-literal chunk in a file (JSX prose is not counted). */
function stringTexts(file: string): string[] {
	const ast = parseAst(readFileSync(file, 'utf8'), { lang: file.endsWith('.tsx') ? 'tsx' : 'ts' }) as unknown as AstNode;
	const out: string[] = [];
	const visit = (node: unknown): void => {
		if (Array.isArray(node)) {
			node.forEach(visit);
			return;
		}
		if (!node || typeof node !== 'object') return;
		const n = node as AstNode;
		if (n.type === 'Literal' && typeof n.value === 'string') out.push(n.value);
		else if (n.type === 'TemplateElement') out.push(String((n.value as { cooked?: string } | null)?.cooked ?? ''));
		else if (n.type === 'JSXAttribute' && NOT_CLASS_ATTR.test(String((n.name as AstNode | undefined)?.name ?? ''))) return;
		else if (n.type !== 'JSXText') for (const key of Object.keys(n)) if (key !== 'type') visit(n[key]);
	};
	visit(ast);
	return out;
}

export function countBootstrap(file: string): number {
	return stringTexts(file)
		.flatMap((s) => s.split(/\s+/))
		.filter((t) => BOOTSTRAP_CLASS.test(t)).length;
}

function currentCounts(): Record<string, number> {
	const counts: Record<string, number> = {};
	for (const f of sourceFiles(srcDir).sort()) {
		const n = countBootstrap(f);
		if (n > 0) counts[relative(srcDir, f).replace(/\\/g, '/')] = n;
	}
	return counts;
}

describe('Bootstrap ratchet (React moving off Bootstrap)', () => {
	const counts = currentCounts();
	if (process.env.UPDATE_BOOTSTRAP_BASELINE === '1') {
		writeFileSync(baselinePath, JSON.stringify(counts, null, '\t') + '\n');
	}
	const baseline: Record<string, number> = existsSync(baselinePath) ? JSON.parse(readFileSync(baselinePath, 'utf8')) : {};

	it('never adds Bootstrap classes to a file (new files start at zero)', () => {
		const over = Object.entries(counts)
			.filter(([f, n]) => n > (baseline[f] ?? 0))
			.map(([f, n]) => `${f}: ${n} (baseline ${baseline[f] ?? 0})`);
		expect(over).toEqual([]);
	});

	it('records every reduction in the baseline', () => {
		const lower = Object.entries(baseline)
			.filter(([f, n]) => (counts[f] ?? 0) < n)
			.map(([f, n]) => `${f}: ${counts[f] ?? 0} (baseline ${n})`);
		expect(lower, 'lower frontend/tests/bootstrap-baseline.json (see the comment at the top of this test)').toEqual([]);
	});

	it('keeps the UI primitives and the converted components free of Bootstrap classes', () => {
		for (const f of ['ui/Button.tsx', 'ui/Alert.tsx', 'ui/cx.ts', 'ui/index.ts', 'components/LoadErrorAlert.tsx', 'components/NationBadge.tsx', 'forms/stock/StockDeltaCard.tsx']) {
			expect(counts[f] ?? 0, f).toBe(0);
		}
	});

	it('counts class names, not identifiers or column ids', () => {
		for (const t of ['btn', 'btn-sm', 'd-flex', 'mb-3', 'p-md-4', 'col-md-6', 'col', 'row', 'small', 'text-muted', 'fw-semibold', 'modal-open', 'form-control']) {
			expect(BOOTSTRAP_CLASS.test(t), t).toBe(true);
		}
		for (const t of ['col-program', 'col-verification', 'tw-flex', 'eemts-btn-primary', 'eemts-ui-btn', 'is-declined', 'md:tw-gap-4']) {
			expect(BOOTSTRAP_CLASS.test(t), t).toBe(false);
		}
	});

	it('uses Bootstrap breakpoints for Tailwind, so md:tw-* switches where -md- did', () => {
		const screens = (config as unknown as { theme: { screens: Record<string, string> } }).theme.screens;
		expect(screens).toEqual({ sm: '576px', md: '768px', lg: '992px', xl: '1200px', xxl: '1400px' });
	});
});
