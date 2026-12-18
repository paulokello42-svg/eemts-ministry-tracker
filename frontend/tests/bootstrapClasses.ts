import { readFileSync } from 'node:fs';
// Vite's own parser (Vite 8 runs on rolldown/oxc); TypeScript 7's JS package has no parser API.
import { parseAst } from 'rolldown/parseAst';

/** Shared by bootstrap-ratchet.test.ts and the UI primitive tests (a test file cannot import another). */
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

type AstNode = { type?: string; value?: unknown; [key: string]: unknown };

/** JSX attributes whose values are never class names (role="alert" is not the .alert class; scope="row" is not .row). */
const NOT_CLASS_ATTR = /^(?:role|type|aria-.+|data-.+|id|name|href|title|placeholder|alt|lang|dir|autoComplete|inputMode|scope)$/;

/** Calls whose string arguments are DOM IDs or UI copy rather than CSS class names. */
const NOT_CLASS_CALL = /^(?:getElementById|tr)$/;

/** Prose sentences (periods, question marks, exclamation marks, em-dashes) are never CSS class lists. */
const PROSE_PUNCT = /[.?!—]/;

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
		if (n.type === 'Literal' && typeof n.value === 'string') {
			if (!PROSE_PUNCT.test(n.value)) out.push(n.value);
		} else if (n.type === 'TemplateElement') {
			const cooked = String((n.value as { cooked?: string } | null)?.cooked ?? '');
			if (!PROSE_PUNCT.test(cooked)) out.push(cooked);
		} else if (n.type === 'TSLiteralType') {
			// A string in a type (Omit<Props, 'placeholder'>) is never rendered as a class.
			return;
		} else if (n.type === 'JSXAttribute' && NOT_CLASS_ATTR.test(String((n.name as AstNode | undefined)?.name ?? ''))) {
			return;
		} else if (n.type === 'CallExpression') {
			const callee = n.callee as AstNode | undefined;
			const method = callee?.type === 'MemberExpression' ? String((callee.property as AstNode | undefined)?.name ?? '') : String(callee?.name ?? '');
			if (NOT_CLASS_CALL.test(method)) return;
			if (method === 'setAttribute' && Array.isArray(n.arguments) && n.arguments[0]?.type === 'Literal' && NOT_CLASS_ATTR.test(String(n.arguments[0].value ?? ''))) return;
			for (const key of Object.keys(n)) if (key !== 'type') visit(n[key]);
		} else if (n.type !== 'JSXText') {
			for (const key of Object.keys(n)) if (key !== 'type') visit(n[key]);
		}
	};
	visit(ast);
	return out;
}

/** Static i18n dictionary files hold translated prose strings, not CSS classes (bootstrap-free.test.ts still guards them for real class/selector/data-bs-* tokens). */
const STATIC_I18N_DICTIONARY = /[\\/]frontend[\\/]src[\\/]i18n[\\/](?:tier\d+-[^\\/]+|dictionaries)\.ts$/;

export function countBootstrap(file: string): number {
	if (STATIC_I18N_DICTIONARY.test(file)) return 0;
	return stringTexts(file)
		.flatMap((s) => s.split(/\s+/))
		.filter((t) => BOOTSTRAP_CLASS.test(t)).length;
}

