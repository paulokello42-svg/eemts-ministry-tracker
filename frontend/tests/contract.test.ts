import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CALENDAR_JUMP_EVENT, LEGACY_EVENTS } from '../src/legacy';
import { FEATURE_IDS } from '../src/features';
import { SCREEN_IDS } from '../src/screens';

const pluginDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../eemts-ministry-tracker');
const plugin = (rel: string): string => readFileSync(resolve(pluginDir, rel), 'utf8');

/**
 * Cross-language contract between the React layer, the PHP switchboard and the legacy shell/JS.
 * Breaking any of these silently disables React screens (or the legacy fallback) in production.
 */
describe('React ↔ PHP ↔ legacy contract', () => {
	it('screen ids match EEMTS\\Frontend\\ReactScreens::SCREENS', () => {
		const php = plugin('includes/Frontend/ReactScreens.php');
		const m = php.match(/public const SCREENS = \[([^\]]*)\]/);
		expect(m).not.toBeNull();
		const phpIds = [...m![1]!.matchAll(/'([a-z]+)'/g)].map((x) => x[1]);
		expect(phpIds).toEqual([...SCREEN_IDS]);
	});

	it('feature ids match EEMTS\\Frontend\\ReactScreens::FEATURES and never clash with screen ids', () => {
		const php = plugin('includes/Frontend/ReactScreens.php');
		const m = php.match(/public const FEATURES = \[([^\]]*)\]/);
		expect(m).not.toBeNull();
		expect([...m![1]!.matchAll(/'([a-z]+)'/g)].map((x) => x[1])).toEqual([...FEATURE_IDS]);
		expect(FEATURE_IDS.filter((f) => (SCREEN_IDS as readonly string[]).includes(f))).toEqual([]);
	});

	it('modals.js hands the Workshop form to React first and exposes notifySaved', () => {
		for (const file of ['assets/js/modals.js', 'assets/js/modals.min.js']) {
			const js = plugin(file);
			expect(js, file).toMatch(/openInReact\(\s*["']openWorkshop["']/);
			expect(js, file).toMatch(/openInReact\(\s*["']openImplementation["']/);
			expect(js, file).toMatch(/notifySaved/);
		}
		expect(plugin('assets/js/ui.min.js')).toMatch(/getLanguageCatalog/);
	});

	it('modals.js hands the stock forms to React first and keeps their legacy openers for the fallback', () => {
		for (const file of ['assets/js/modals.js', 'assets/js/modals.min.js']) {
			const js = plugin(file);
			for (const method of ['openRestock', 'openAddBooks', 'openHfkGuidance']) {
				expect(js, `${file} ${method}`).toMatch(new RegExp(`openInReact\\(\\s*["']${method}["']`));
				expect(js, `${file} ${method}Modal export`).toMatch(new RegExp(`${method}Modal[,:}\\s]`));
			}
		}
		const routes = plugin('includes/Api/RestRoutes.php');
		expect(routes, 'GET /inventory must honour exact=1 (the approval cards rely on it)').toMatch(/get_param\(\s*'exact'\s*\)/);
		expect(routes, 'direct add-books must store its idempotent response').toMatch(/store_idempotency_response\(\s*\$request,\s*'add_books',\s*\$direct_out\s*\)/);
	});

	it('the offline review window exists in the shell and state.js registers how queued items are sent', () => {
		const shell = plugin('templates/portal-shell.php');
		for (const file of ['assets/js/offline-queue.js', 'assets/js/offline-queue.min.js']) {
			const js = plugin(file);
			for (const id of ['eemtsOfflineReviewModal', 'eemts-offline-review-list', 'eemts-low-conn-bar']) {
				expect(js, `${file} uses #${id}`).toContain(id);
				expect(shell.split(`id="${id}"`).length - 1, `one id="${id}" in the shell`).toBe(1);
			}
		}
		for (const file of ['assets/js/state.js', 'assets/js/state.min.js']) {
			expect(plugin(file), file).toMatch(/EEMTS_Offline\.setPoster\(/);
		}
	});

	it('every screen id has a #pane-<id> in the portal shell', () => {
		const shell = plugin('templates/portal-shell.php');
		for (const id of SCREEN_IDS) {
			expect(shell, `missing id="pane-${id}"`).toContain(`id="pane-${id}"`);
		}
	});

	it('the shell loads the React bundle after state.min.js and passes the screen config', () => {
		const shell = plugin('templates/portal-shell.php');
		const stateAt = shell.indexOf("assets/js/state.min.js");
		const reactAt = shell.indexOf('ReactScreens::script_tag()');
		expect(stateAt).toBeGreaterThan(-1);
		expect(reactAt).toBeGreaterThan(stateAt);
		expect(shell).toContain('react: <?php echo wp_json_encode( \\EEMTS\\Frontend\\ReactScreens::client_config() ); ?>');
	});

	it('state.js exposes the bridge and emits the lifecycle events React listens to', () => {
		for (const file of ['assets/js/state.js', 'assets/js/state.min.js']) {
			const js = plugin(file);
			expect(js, file).toContain('window.EEMTS_Legacy');
			for (const name of [LEGACY_EVENTS.contextReady, LEGACY_EVENTS.dataUpdated, LEGACY_EVENTS.pinsChanged, CALENDAR_JUMP_EVENT]) {
				expect(js, `${file} never emits ${name}`).toMatch(new RegExp(`emitLegacyEvent\\(['"]${name}['"]`));
			}
		}
	});

	it('governance-hub.js exposes the read-only hub bridge and emits eemts:governance-updated', () => {
		const types = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/governance.ts'), 'utf8');
		const block = types.match(/export interface GovernanceHub \{([\s\S]*?)\n\}/);
		expect(block).not.toBeNull();
		const methods = [...block![1]!.matchAll(/^\t([a-zA-Z]+)\(/gm)].map((m) => m[1]!);
		expect(methods).toContain('getCurrent');
		for (const file of ['assets/js/governance-hub.js', 'assets/js/governance-hub.min.js']) {
			const js = plugin(file);
			const at = js.search(/window\.EEMTS_GovernanceHub\s*=\s*\{/);
			expect(at, file).toBeGreaterThan(-1);
			for (const name of methods) {
				expect(js.slice(at), `${file} hub is missing ${name}`).toMatch(new RegExp(`\\b${name}\\s*:`));
			}
			expect(js, file).toMatch(new RegExp(`CustomEvent\\(['"]${LEGACY_EVENTS.governanceUpdated}['"]`));
		}
	});

	it('state.js implements every bridge helper and row action the screens call', () => {
		const types = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../src/legacy.ts'), 'utf8');
		const block = types.match(/export interface LegacyActions \{([\s\S]*?)\n\}/);
		expect(block).not.toBeNull();
		const actionNames = [...block![1]!.matchAll(/^\t([a-zA-Z]+)\(/gm)].map((m) => m[1]!);
		expect(actionNames.length).toBeGreaterThanOrEqual(11);
		for (const file of ['assets/js/state.js', 'assets/js/state.min.js']) {
			const js = plugin(file);
			const at = js.search(/window\.EEMTS_Legacy\s*=\s*\{/);
			expect(at, file).toBeGreaterThan(-1);
			const bridge = js.slice(at);
			for (const name of ['getState', 'apiFetch', 'refreshWorkspace', 'renderCurrentViews', 'filterByTimeframe', 'isHfkRecord', 'getCategoryLabels', 'getAnalyticsInput', 'actions', ...actionNames]) {
				expect(bridge, `${file} bridge is missing ${name}`).toMatch(new RegExp(`\\b${name}\\s*:`));
			}
		}
	});
});

describe('UI audit P0 regression guards (legacy JS, PHP, CSS)', () => {
	it('governance hub: church profile uses its own apiGet, HFK approvals read req_code, consent accepts context', () => {
		for (const file of ['assets/js/governance-hub.js', 'assets/js/governance-hub.min.js']) {
			const js = plugin(file);
			expect(js, file).not.toMatch(/\bapiFetch\(/);
			expect(js, file).not.toMatch(/request_code/);
			expect(js, file).toMatch(/status\s*===\s*["']context["']/);
		}
	});

	it('state.js never queues sign-in, PIN, passkey or 2FA requests offline', () => {
		for (const file of ['assets/js/state.js', 'assets/js/state.min.js']) {
			const js = plugin(file);
			expect(js, file).toMatch(/!navigator\.onLine\s*&&\s*options\.method\s*===\s*["']POST["']\s*&&\s*path\.indexOf\(["']\/auth\/["']\)\s*===\s*0\)/);
			expect(js, file).not.toMatch(/EEMTS_GovernanceHub\.refresh\b/);
		}
	});

	it('PHP: dark email logo is embedded, program save reads story_collection_config, SW caches only the portal page', () => {
		expect(plugin('includes/Mail/SmtpMailer.php')).toMatch(/'ee-logo-dark'\s*=>\s*'ee-logo-dark\.png'/);
		expect(plugin('includes/Admin/AdminMenu.php')).not.toMatch(/story_rules_config/);
		expect(plugin('includes/Pwa/PwaHandler.php')).toMatch(/isPortalPage && resp && resp\.status === 200/);
	});

	it('portal CSS: dark calendar hover, dark links and the 768px filter drawer', () => {
		const src = plugin('assets/css/eemts-portal.css');
		const min = plugin('assets/css/eemts-portal.min.css');
		expect(src).toMatch(/html\[data-eemts-theme="dark"\] \.eemts-cal-event-card:hover/);
		expect(min).toMatch(/html\[data-eemts-theme=dark\] \.eemts-cal-event-card:hover/);
		expect(min).toMatch(/--bs-link-color:#5896ff/);
		expect(src).not.toMatch(/@media \(max-width: 768px\) \{\n\t\.eemts-pill-nav-wrap/);
	});
});

describe('UI audit P1 regression guards (legacy JS)', () => {
	it('i18n.js leaves React text alone and announces new translations', () => {
		for (const file of ['assets/js/i18n.js', 'assets/js/i18n.min.js']) {
			const js = plugin(file);
			expect(js, file).toMatch(/data-eemts-react-root/);
			expect(js, file).toContain(LEGACY_EVENTS.translationsUpdated);
		}
	});

	it('state.js binds legacy rows once and never React rows; refreshWorkspace records loadError', () => {
		for (const file of ['assets/js/state.js', 'assets/js/state.min.js']) {
			const js = plugin(file);
			expect(js, file).toMatch(/closest\(["']\[data-eemts-react-root\]["']\)\s*\|\|\s*trEl\.dataset\.eemtsRowBound/);
			expect(js, file).toMatch(/state\.loadError\s*=/);
		}
	});

	it('governance hub reads the signed-in context from the state.js bridge', () => {
		for (const file of ['assets/js/governance-hub.js', 'assets/js/governance-hub.min.js']) {
			expect(plugin(file), file).not.toMatch(/EEMTS_STATE\b/);
		}
	});
});

describe('UI audit P1 regression guards (auth and Story Studio)', () => {
	it('state.js: pageshow reaches the login step switcher, backup codes are not cut short, PIN sign-in keeps the saved scope', () => {
		for (const file of ['assets/js/state.js', 'assets/js/state.min.js']) {
			const js = plugin(file);
			expect(js, file).toMatch(/const showLoginStep\s*=\s*authShowLoginStep\s*=/);
			expect(js, file).toMatch(/totpAutoTimer\s*=\s*setTimeout/);
			expect(js, file).not.toMatch(/rememberConfiguredAccount\(res\.context\);\s*if\s*\(res\.context\?\.email\)\s*localStorage\.removeItem\(scopeStorageKey/);
		}
	});

	it('stories.js: cache cleared on save and media delete, latest open arguments, beats saved and restored', () => {
		for (const file of ['assets/js/stories.js', 'assets/js/stories.min.js']) {
			const js = plugin(file);
			expect(js.match(/storyCache\.delete\(/g)?.length ?? 0, file).toBeGreaterThanOrEqual(3);
			expect(js, file).toMatch(/storyManagerArgs\s*=\s*\{/);
			expect(js, file).toMatch(/saveDraftSoon\(\)/);
			expect(js, file).toMatch(/beatValues\s*=\s*Object\.assign\(\{\},\s*savedDraft\.beats\)/);
		}
	});
});

describe('UI audit P1 regression guards (admin console and service worker)', () => {
	it('AdminMenu never prints a stored secret back into the page and shows err / drive_err / authors_mapped notices', () => {
		const php = plugin('includes/Admin/AdminMenu.php');
		for (const field of ['webhook_secret', 'bi_api_key', 'translate_api_key']) {
			expect(php, field).not.toMatch(new RegExp(`name="${field}"[^>]*value="<\\?php echo esc_attr\\( Crypto::get_secret_option`));
			expect(php, field).toContain(`self::save_secret_field( `);
			expect(php, field).toContain(`name="${field}_clear"`);
		}
		expect(php).not.toMatch(/esc_textarea\( Crypto::get_secret_option\( DriveBackupWorker::OPTION_SERVICE_JSON/);
		expect(php).toMatch(/\$_GET\['err'\]/);
		expect(php).toMatch(/\$_GET\['drive_err'\]/);
		expect(php).toMatch(/\$_GET\['authors_mapped'\]/);
		expect(php).not.toContain('class="eemts-icon-xs"');
		expect(php).toMatch(/activeLangList\.map\(escLang\)/);
	});

	it('importer wizard bar has one column per step (3)', () => {
		for (const file of ['assets/css/eemts-admin.css', 'assets/css/eemts-admin.min.css']) {
			expect(plugin(file), file).toMatch(/\.eemts-adm-wizard-bar\s*\{[^}]*grid-template-columns:\s*repeat\(3,/);
		}
	});

	it('service worker: CDN precache lands in the CDN cache, React CSS versions the shell, sign-out clears the cached portal page', () => {
		const php = plugin('includes/Pwa/PwaHandler.php');
		expect(php).toMatch(/caches\.open\(EEMTS_CDN_CACHE\)\]\)/);
		expect(php).toContain('ReactScreens::CSS_FILE');
		expect(php).toMatch(/CLEAR_API_CACHE[\s\S]{0,300}cache\.delete\(PORTAL_URL\)/);
		for (const file of ['assets/js/state.js', 'assets/js/state.min.js']) {
			expect(plugin(file), file).toMatch(/controller\.postMessage\(\{\s*type:\s*["']CLEAR_API_CACHE["']\s*\}\)/);
		}
	});
});

describe('UI audit P1-14 accessibility guards (portal shell and WP Admin)', () => {
	// A <label> must name a control: for="", a wrapped control, or (for a group) an id that
	// a role="group"/"radiogroup" element points at with aria-labelledby.
	const unnamedLabels = (html: string) => {
		const out: string[] = [];
		for (const m of html.matchAll(/<label\b((?:<\?php[\s\S]*?\?>|[^>])*)>([\s\S]*?)<\/label>/g)) {
			const [, attrs = '', inner = ''] = m;
			if (/\bfor\s*=/.test(attrs) || /<(input|select|textarea)\b/.test(inner)) continue;
			const id = attrs.match(/\bid="([^"]+)"/)?.[1];
			if (id && html.includes(`aria-labelledby="${id}"`)) continue;
			out.push(inner.replace(/<[^>]+>/g, '').trim().slice(0, 50));
		}
		return out;
	};

	it('every label in the portal shell and admin console names its control', () => {
		expect(unnamedLabels(plugin('templates/portal-shell.php'))).toEqual([]);
		expect(unnamedLabels(plugin('includes/Admin/AdminMenu.php'))).toEqual([]);
	});

	it('legacy modals are named and their close buttons are labelled', () => {
		const shell = plugin('templates/portal-shell.php');
		const roots = [...shell.matchAll(/<div\b[^>]*\bclass="modal(?:\s[^"]*)?"[^>]*>/g)].map((m) => m[0]);
		expect(roots.length).toBeGreaterThanOrEqual(26);
		for (const tag of roots) expect(tag).toMatch(/aria-labelledby="|aria-label="/);
		for (const m of shell.matchAll(/<button\b[^>]*class="btn-close[^"]*"[^>]*>/g)) expect(m[0]).toContain('aria-label=');
		expect(shell).toMatch(/id="eemts-auth-error"[^>]*role="alert"/);
	});

	it('dark mode gives filled blue badges dark ink', () => {
		for (const file of ['assets/css/eemts-portal.css', 'assets/css/eemts-portal.min.css']) {
			expect(plugin(file), file).toMatch(/html\[data-eemts-theme="?dark"?\] \.eemts-badge-blue,\s*html\[data-eemts-theme="?dark"?\] \.eemts-portal-body \.bg-primary\s*\{\s*color:\s*#0f172a\s*!important/);
		}
	});
});

describe('UI audit P1-14 accessibility guards (command palette and record drawer)', () => {
	it('command palette is a combobox over a listbox, with the highlight exposed and results announced', () => {
		const shell = plugin('templates/portal-shell.php');
		expect(shell).toMatch(/id="eemts-cmd-search-input"[^>]*role="combobox"[^>]*aria-controls="eemts-cmd-search-results"/);
		expect(shell).toMatch(/id="eemts-cmd-search-results"[^>]*role="listbox"/);
		expect(shell).toMatch(/id="eemts-cmd-search-status"[^>]*role="status"/);
		for (const file of ['assets/js/state.js', 'assets/js/state.min.js']) {
			const js = plugin(file);
			expect(js, file).toMatch(/role="option" tabindex="-1"/);
			expect(js, file).toMatch(/aria-activedescendant/);
			expect(js, file).toMatch(/setCmdActive\(rows,\s*\(curIdx\s*\+\s*1\)\s*%\s*rows\.length\)/);
		}
	});

	it('record drawer returns focus to what opened it, unless focus already moved on', () => {
		for (const file of ['assets/js/state.js', 'assets/js/state.min.js']) {
			const js = plugin(file);
			expect(js, file).toMatch(/bindDrawerFocusReturn\(document\.getElementById\(["']eemtsRecordDetailDrawer["']\)\)/);
			expect(js, file).toMatch(/hidden\.bs\.offcanvas/);
			expect(js, file).toMatch(/document\.querySelector\(["']\.modal\.show, \[data-eemts-react-modal\]["']\)/);
		}
		expect(plugin('templates/portal-shell.php')).toMatch(/id="eemtsRecordDrawerBackBtn"[^>]*aria-label=/);
	});

	it('legacy code sees an open React modal through its data-eemts-react-modal marker (React off Bootstrap)', () => {
		const modal = readFileSync(resolve(pluginDir, '../frontend/src/ui/Modal.tsx'), 'utf8');
		expect(modal).toMatch(/export const REACT_MODAL_ATTR = 'data-eemts-react-modal';/);
		expect(modal).not.toMatch(/className="modal\b|(?<![\w-])modal-(?:backdrop|open|dialog|content|header|body|footer|title)\b/);
		for (const file of ['assets/js/ui.js', 'assets/js/ui.min.js']) {
			// The confirm dialog stacks above a React modal.
			expect(plugin(file), file).toMatch(/hasParentModal\s*=\s*document\.querySelectorAll\(["']\.modal\.show, \[data-eemts-react-modal\]["']\)/);
		}
		for (const file of ['assets/js/i18n.js', 'assets/js/i18n.min.js']) {
			// Page translation leaves a React modal's text to React.
			expect(plugin(file), file).toMatch(/closest\(["']\[data-eemts-react-root\], \[data-eemts-react-forms\], \[data-eemts-react-modal\]["']\)/);
		}
	});
});

describe('UI audit P1-15 guard (WP Admin email preview)', () => {
	it('keeps the server render until an edit, follows resolve_callout, and themes with the email\'s own CSS', () => {
		const php = plugin('includes/Admin/AdminMenu.php');
		expect(php).not.toMatch(/\}, 60\);/);
		expect(php).not.toContain('eemts-preview-forced-theme');
		expect(php).toMatch(/rule\.media\.mediaText = currentDark \? 'all' : 'not all'/);
		expect(php).toMatch(/inp\.addEventListener\('input', markDirty\)/);
		expect(php).toMatch(/if \(dirty\) syncLive\(\)/);
		expect(php).toContain('EmailTemplate::last_default_callout()');
		expect(php).toMatch(/applyVars\(resolveCallout\(calloutInp\.value\)\)/);
		expect(php).toMatch(/textPre\.textContent = textFromDoc\(doc, sVal\)/);
	});
});
