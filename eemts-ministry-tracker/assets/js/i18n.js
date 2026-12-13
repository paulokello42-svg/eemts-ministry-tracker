window.EEMTS_I18N = (() => {
	let currentLocale = localStorage.getItem('eemts_locale') || 'en-US';
	let locales = {};
	let dictionary = {};
	let dynamicCache = {}; // { locale: { original: translated } }
	let showOriginal = false;
	let serverReady = false;
	let translateEndpointFn = null;
	let onLocaleChangedFn = null;

	function init(metaLocales, dict, { translateEndpoint, onLocaleChanged, dynamicTranslateReady } = {}) {
		locales = metaLocales || {};
		dictionary = dict || {};
		translateEndpointFn = translateEndpoint || null;
		onLocaleChangedFn = onLocaleChanged || null;
		serverReady = !!dynamicTranslateReady;

		const renderLanguageDropdownMenus = () => {
			const codes = Object.keys(locales);
			['eemts-lang-menu-list', 'eemts-login-lang-menu-list'].forEach((listId) => {
				const host = document.getElementById(listId);
				if (!host) return;
				host.innerHTML = codes.map((code) => {
					const isAct = code === currentLocale;
					const lbl = (locales[code] && locales[code].label) || code;
					return `<button type="button" class="eemts-notif-item justify-content-between align-items-center${isAct ? ' is-active-lang' : ''}" data-select-locale="${code}">
						<span class="small ${isAct ? 'fw-bold eemts-text-blue' : 'fw-semibold text-dark'}">${lbl}</span>
						<span class="small ${isAct ? 'fw-bold eemts-text-blue' : 'text-muted'}" style="font-size:0.7rem;">${isAct ? '✓ Active' : code.split('-')[0].toUpperCase()}</span>
					</button>`;
				}).join('');
				if (!host.dataset.langMenuBound) {
					host.dataset.langMenuBound = '1';
					host.addEventListener('click', (ev) => {
						const btn = ev.target.closest('[data-select-locale]');
						if (!btn) return;
						const nextLoc = btn.getAttribute('data-select-locale') || 'en-US';
						setLocale(nextLoc);
						renderLanguageDropdownMenus();
					});
				}
			});
			const shortTag = currentLocale.split('-')[0].toUpperCase();
			['eemts-lang-active-tag', 'eemts-login-lang-active-tag'].forEach((tid) => {
				const tEl = document.getElementById(tid);
				if (tEl) tEl.textContent = shortTag;
			});
		};

		['eemts-locale-select', 'eemts-login-locale-select'].forEach((selId) => {
			const select = document.getElementById(selId);
			if (select) {
				select.innerHTML = Object.keys(locales).map((code) => {
					const selected = code === currentLocale ? 'selected' : '';
					return `<option value="${code}" ${selected}>${locales[code].label}</option>`;
				}).join('');
				select.addEventListener('change', (e) => {
					setLocale(e.target.value);
					renderLanguageDropdownMenus();
				});
			}
		});
		renderLanguageDropdownMenus();

		const toggleBtn = document.getElementById('eemts-toggle-original-btn');
		if (toggleBtn) {
			toggleBtn.addEventListener('click', () => {
				showOriginal = !showOriginal;
				updateOriginalToggleUi();
				applyDomTranslations();
				if (typeof onLocaleChangedFn === 'function') onLocaleChangedFn(currentLocale);
			});
		}

		applyLocale(currentLocale);
	}

	function t(text) {
		const table = dictionary[currentLocale] || {};
		return table[text] || text;
	}

	function d(rawText) {
		const src = String(rawText ?? '');
		if (!src.trim() || showOriginal || currentLocale === 'en-US') {
			return src;
		}
		const locMap = dynamicCache[currentLocale] || {};
		return locMap[src] || t(src);
	}

	async function tryBrowserTranslatorFallback(missingStrings, targetLocale) {
		if (typeof window.Translator === 'undefined' || !window.Translator.create) {
			return {};
		}
		const apiCode = (locales[targetLocale] && locales[targetLocale].api_code) || targetLocale.split('-')[0];
		if (!apiCode || apiCode === 'en') return {};

		try {
			const translator = await window.Translator.create({
				sourceLanguage: 'en',
				targetLanguage: apiCode,
			});
			const out = {};
			for (const str of missingStrings.slice(0, 60)) {
				try {
					out[str] = await translator.translate(str);
				} catch (e) {
					out[str] = str;
				}
			}
			return out;
		} catch (e) {
			return {};
		}
	}

	async function translateDynamic(texts = []) {
		if (showOriginal || currentLocale === 'en-US') {
			return;
		}
		if (!dynamicCache[currentLocale]) dynamicCache[currentLocale] = {};
		const locMap = dynamicCache[currentLocale];

		const missing = Array.from(new Set(
			(texts || [])
				.map((s) => String(s ?? '').trim())
				.filter((s) => s.length >= 2 && !/^[\d\s.,:%+\-–—\/()]+$/.test(s) && !locMap[s])
		));

		if (!missing.length) return;

		if (serverReady && translateEndpointFn) {
			for (let i = 0; i < missing.length; i += 60) {
				const slice = missing.slice(i, i + 60);
				try {
					const res = await translateEndpointFn(currentLocale, slice);
					const map = (res && res.translations) || {};
					Object.keys(map).forEach((k) => {
						if (map[k]) locMap[k] = map[k];
					});
				} catch (e) {
					// Fallback to browser built-in translator if server call fails
					const fallbackMap = await tryBrowserTranslatorFallback(slice, currentLocale);
					Object.keys(fallbackMap).forEach((k) => {
						if (fallbackMap[k]) locMap[k] = fallbackMap[k];
					});
				}
			}
		} else {
			const browserMap = await tryBrowserTranslatorFallback(missing, currentLocale);
			Object.keys(browserMap).forEach((k) => {
				if (browserMap[k]) locMap[k] = browserMap[k];
			});
		}
	}

	/**
	 * Sweeps all static & executive UI labels, card titles/subtitles, KPI captions,
	 * Identity Wall, buttons, table headers, and modals non-destructively.
	 */
	// React renders its own text (translated with EEMTS_I18N.d); changing it here would detach
	// React's text nodes, so its updates were lost and it could crash. Legacy islands inside
	// React screens are still legacy markup and are translated as before.
	function isReactText(el) {
		return Boolean(el.closest('[data-eemts-react-root], [data-eemts-react-forms], [data-eemts-react-modal]')) && !el.closest('[data-eemts-legacy-island]');
	}

	async function translateDomTree(rootEl = document.body) {
		if (!rootEl) return;
		const selector = [
			'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'label', 'th',
			'.modal-title', '.form-text',
			'.eemts-card-title', '.eemts-card-sub',
			'.eemts-mini-kpi-lbl', '.eemts-section-eyebrow',
			'.eemts-headline-lbl', '.eemts-fp-lbl',
			'.eemts-greeting-title', '.eemts-pill-action-btn',
			'.eemts-gauge-tab', '.eemts-lb-sort-btn',
			'.eemts-wall-eyebrow', '.eemts-wall-text', '.eemts-wall-label-pill',
			'.eemts-auth-heading', '.eemts-auth-sub', '.eemts-field-label',
			'.list-group-item strong', '.list-group-item p',
			'#eemts-analytics-subtitle', '#chart-compare-sub', '#sp-card-sub'
		].join(', ');

		const nodes = Array.from(rootEl.querySelectorAll(selector)).filter((el) => {
			if (el.closest('script, style, svg, select, textarea, input')) return false;
			if (el.querySelector('input, select, textarea, button, table, svg')) return false;
			return true;
		});

		const bag = [];
		const reactBag = [];
		nodes.forEach((el) => {
			if (el.children.length === 0) {
				const txt = el.textContent.trim();
				if (txt.length >= 2 && isReactText(el)) {
					// Fetch React's strings too, without touching its nodes.
					reactBag.push(txt);
				} else if (txt.length >= 2) {
					if (!el.dataset.eemtsOrig) {
						el.dataset.eemtsOrig = txt;
					} else if (currentLocale === 'en-US') {
						el.dataset.eemtsOrig = txt;
					}
					bag.push(el.dataset.eemtsOrig);
				}
			}
		});

		const known = Object.keys(dynamicCache[currentLocale] || {}).length;
		await translateDynamic(bag.concat(reactBag));
		applyDomTranslations(rootEl);
		// Lets React screens re-render with the translations that just arrived.
		if (reactBag.length && Object.keys(dynamicCache[currentLocale] || {}).length > known) {
			window.dispatchEvent(new CustomEvent('eemts:translations-updated'));
		}
	}

	function applyDomTranslations(rootEl = document.body) {
		if (!rootEl) return;
		rootEl.querySelectorAll('[data-eemts-orig]').forEach((el) => {
			const orig = el.dataset.eemtsOrig;
			if (!orig || isReactText(el)) return;
			el.textContent = (showOriginal || currentLocale === 'en-US') ? orig : d(orig);
		});
	}

	function updateOriginalToggleUi() {
		const btn = document.getElementById('eemts-toggle-original-btn');
		const lbl = document.getElementById('eemts-toggle-original-lbl');
		if (!btn || !lbl) return;
		const isNonDefault = currentLocale !== 'en-US';
		btn.style.display = isNonDefault ? 'inline-flex' : 'none';
		lbl.textContent = showOriginal ? t('Translated') : t('Show Original');
	}

	function setLocale(locale) {
		currentLocale = dictionary[locale] ? locale : 'en-US';
		localStorage.setItem('eemts_locale', currentLocale);
		['eemts-locale-select', 'eemts-login-locale-select'].forEach((id) => {
			const s = document.getElementById(id);
			if (s && s.value !== currentLocale) s.value = currentLocale;
		});
		showOriginal = false;
		applyLocale(currentLocale);
		if (typeof onLocaleChangedFn === 'function') {
			onLocaleChangedFn(currentLocale);
		}
	}

	// Swap Bootstrap's left-to-right / right-to-left build to match the page direction. The new sheet loads
	// next to the old one, which is removed only once it has loaded, so the page never shows unstyled; if it
	// cannot load (offline and not cached yet) the current sheet stays.
	let pendingBootstrapSheet = null;

	function syncBootstrapDirection(dir) {
		// A newer change wins over one still loading.
		if (pendingBootstrapSheet) {
			if (pendingBootstrapSheet.parentNode) pendingBootstrapSheet.parentNode.removeChild(pendingBootstrapSheet);
			pendingBootstrapSheet = null;
		}
		const link = document.getElementById('eemts-bootstrap-css');
		if (!link) return;
		const loaded = link.getAttribute('data-loaded-dir') || link.getAttribute('data-dir');
		link.setAttribute('data-loaded-dir', loaded);
		link.setAttribute('data-dir', loaded);
		if (loaded === dir) return;
		const href = link.getAttribute('data-href-' + dir);
		if (!href) return;
		const next = link.cloneNode(false);
		next.removeAttribute('id');
		const sri = link.getAttribute('data-sri-' + dir);
		if (sri) next.setAttribute('integrity', sri);
		next.setAttribute('href', href);
		next.setAttribute('data-dir', dir);
		next.setAttribute('data-loaded-dir', dir);
		next.addEventListener('load', () => {
			if (pendingBootstrapSheet !== next) return;
			pendingBootstrapSheet = null;
			if (link.parentNode) link.parentNode.removeChild(link);
			next.id = 'eemts-bootstrap-css';
		}, { once: true });
		next.addEventListener('error', () => {
			if (pendingBootstrapSheet === next) pendingBootstrapSheet = null;
			if (next.parentNode) next.parentNode.removeChild(next);
		}, { once: true });
		pendingBootstrapSheet = next;
		link.parentNode.insertBefore(next, link.nextSibling);
	}

	function applyLocale(locale) {
		const info = locales[locale] || { dir: 'ltr' };
		const activeLbl = info.label || locale;
		['eemts-locale-select', 'eemts-login-locale-select'].forEach((id) => {
			const wrap = document.getElementById(id)?.closest('.eemts-lang-icon-btn');
			if (wrap) wrap.setAttribute('title', `Language: ${activeLbl}`);
		});
		const dir = info.dir === 'rtl' ? 'rtl' : 'ltr';
		document.documentElement.setAttribute('dir', dir);
		syncBootstrapDirection(dir);
		document.documentElement.setAttribute('lang', locale);
		document.querySelectorAll('[data-i18n]').forEach((el) => {
			const key = el.getAttribute('data-i18n');
			if (key) el.textContent = t(key);
		});
		applyDomTranslations();
		updateOriginalToggleUi();
		const authEl = document.getElementById('eemts-auth-screen');
		if (authEl && authEl.style.display !== 'none' && locale !== 'en-US') {
			translateDomTree(authEl).catch(() => {});
		}
	}

	function getLocale() {
		return currentLocale;
	}

	return { init, t, d, translateDynamic, translateDomTree, applyDomTranslations, setLocale, applyLocale, getLocale };
})();
