(function () {
	'use strict';

	const cState = {
		cursorDate: null,
		viewMode: (typeof window !== 'undefined' && window.innerWidth < 640) ? 'agenda' : 'month',     // 'month' | 'week' | 'agenda'
		typeFilter: 'all',     // 'all' | 'workshop' | 'implementation' | 'pinned'
		statusFilter: 'all',   // 'all' | 'upcoming' | 'completed'
		searchQuery: '',
		eventsCache: [],
		dataProviders: null,
		initialized: false,
	};

	function esc(str) {
		return window.EEMTS_UI && window.EEMTS_UI.escapeHtml
			? window.EEMTS_UI.escapeHtml(str)
			: String(str == null ? '' : str)
				.replace(/&/g, '&amp;')
				.replace(/</g, '&lt;')
				.replace(/>/g, '&gt;')
				.replace(/"/g, '&quot;');
	}

	function pad2(n) {
		return String(n).padStart(2, '0');
	}

	function toIsoDate(dt) {
		return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate());
	}

	function parseIsoDate(s) {
		if (!s) return null;
		const p = String(s).slice(0, 10).split('-');
		if (p.length !== 3) return null;
		return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
	}

	function addDays(dt, n) {
		const c = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate());
		c.setDate(c.getDate() + n);
		return c;
	}

	function startOfWeekMonday(dt) {
		const day = dt.getDay();
		const diff = (day === 0 ? -6 : 1 - day);
		return addDays(dt, diff);
	}

	function fmtRangeShort(s, e) {
		const ds = parseIsoDate(s);
		if (!ds) return s || '';
		const opts = { month: 'short', day: 'numeric', year: 'numeric' };
		const sTxt = ds.toLocaleDateString('en-US', opts);
		const de = parseIsoDate(e);
		if (!de || toIsoDate(de) === toIsoDate(ds)) return sTxt;
		return sTxt + ' – ' + de.toLocaleDateString('en-US', opts);
	}

	function getIso2ForNation(nationName) {
		if (!nationName || !window.EEMTS_UI || !window.EEMTS_UI.getWorldNations) return '';
		const list = window.EEMTS_UI.getWorldNations() || [];
		const low = String(nationName).trim().toLowerCase();
		const found = list.find(function (w) { return String(w.name || '').toLowerCase() === low; });
		return found && found.iso2 ? String(found.iso2).toLowerCase() : '';
	}

	function renderMiniFlag(nationName) {
		const iso2 = getIso2ForNation(nationName);
		if (window.EEMTS_UI && typeof window.EEMTS_UI.renderFlagImg === 'function') {
			return window.EEMTS_UI.renderFlagImg(iso2, nationName, 'eemts-real-flag-xs');
		}
		return '';
	}

	function expandEventDates(ev) {
		const ds = parseIsoDate(ev.startDate);
		if (!ds) return [];
		// Multi-day span for workshops and pinned events (implementations span start & graduation dates)
		if (ev.kind === 'implementation') {
			const dates = [ev.startDate];
			if (ev.endDate && ev.endDate !== ev.startDate) {
				dates.push(ev.endDate);
			}
			return dates;
		}
		const de = parseIsoDate(ev.endDate || ev.startDate);
		if (!de || de <= ds) return [ev.startDate];
		const out = [];
		const maxDays = 14;
		for (let i = 0; i < maxDays; i++) {
			const cur = addDays(ds, i);
			if (cur > de) break;
			out.push(toIsoDate(cur));
		}
		return out.length ? out : [ev.startDate];
	}

	function collectNormalizedEvents() {
		if (!cState.dataProviders) return [];
		const workshops = cState.dataProviders.getWorkshops() || [];
		const implementations = cState.dataProviders.getImplementations() || [];
		const programs = cState.dataProviders.getPrograms() || [];
		const activeProgId = Number(cState.dataProviders.getActiveProgramId() || 0);
		const pinned = (window.EEMTS_GovernanceHub && window.EEMTS_GovernanceHub.getPinnedEvents)
			? (window.EEMTS_GovernanceHub.getPinnedEvents() || [])
			: [];

		const progLookup = {};
		programs.forEach(function (p) {
			progLookup[Number(p.id)] = p;
		});

		const all = [];

		workshops.forEach(function (w) {
			if (w.status === 'Cancelled' || !w.startDate) return;
			if (activeProgId > 0 && Number(w.programId) !== activeProgId) return;
			const pObj = progLookup[Number(w.programId)] || {};
			const pCfg = pObj.data_collection_config || {};
			all.push({
				id: 'ws-' + String(w.code),
				kind: 'workshop',
				kindLabel: 'Workshop',
				code: String(w.code || ''),
				title: String(w.host || w.location || w.code || 'Workshop'),
				programId: Number(w.programId || 0),
				programName: String(w.programName || 'EE Training'),
				brandPrimary: String(pCfg.brand_primary || '#003595'),
				nation: String(w.nation || ''),
				location: String(w.location || ''),
				startDate: String(w.startDate).slice(0, 10),
				endDate: String(w.endDate || w.startDate).slice(0, 10),
				status: String(w.status || 'Scheduled'),
				participants: Number(w.participants || 0),
				churches: Number(w.churches || 0),
			});
		});

		implementations.forEach(function (im) {
			const sDate = String(im.startDate || im.distDate || '').slice(0, 10);
			if (!sDate) return;
			if (activeProgId > 0 && Number(im.programId) !== activeProgId) return;
			const pObj = progLookup[Number(im.programId)] || {};
			const pCfg = pObj.data_collection_config || {};
			all.push({
				id: 'im-' + String(im.code),
				kind: 'implementation',
				kindLabel: 'Implementation',
				code: String(im.code || ''),
				title: String(im.church || im.location || im.code || 'Implementation'),
				programId: Number(im.programId || 0),
				programName: String(im.programName || 'EE Training'),
				brandPrimary: String(pCfg.brand_primary || '#34635c'),
				nation: String(im.nation || ''),
				location: String(im.location || ''),
				startDate: sDate,
				endDate: String(im.distDate || sDate).slice(0, 10),
				status: String(im.status || 'Scheduled'),
				participants: Number(im.actualEnrolled || im.targetChildren || 0),
				churches: 1,
			});
		});

		const isCodePinned = (code) => (typeof window.EEMTS_isRecordPinned === 'function') && window.EEMTS_isRecordPinned(code);
		all.forEach(function (item) {
			item.isPinned = isCodePinned(item.code);
		});

		all.sort(function (a, b) {
			return a.startDate.localeCompare(b.startDate) || a.title.localeCompare(b.title);
		});

		cState.eventsCache = all;
		return all;
	}

	function getFilteredEvents() {
		const all = collectNormalizedEvents();
		const q = cState.searchQuery.trim().toLowerCase();
		const todayIso = toIsoDate(new Date());

		return all.filter(function (ev) {
			if (cState.typeFilter === 'pinned') { if (!ev.isPinned) return false; } else if (cState.typeFilter !== 'all' && ev.kind !== cState.typeFilter) return false;
			if (cState.statusFilter === 'upcoming') {
				const isCompleted = (ev.status === 'Completed' || ev.status === 'Graduated');
				if (isCompleted || (ev.endDate || ev.startDate) < todayIso) return false;
			} else if (cState.statusFilter === 'completed') {
				if (ev.status !== 'Completed' && ev.status !== 'Graduated') return false;
			}
			if (q) {
				const hay = (ev.title + ' ' + ev.code + ' ' + ev.programName + ' ' + ev.nation + ' ' + ev.location + ' ' + ev.status).toLowerCase();
				if (hay.indexOf(q) === -1) return false;
			}
			return true;
		});
	}

	function eventPillClass(kind, status, isPinned) {
		if (isPinned) return 'eemts-cal-pill-pin';
		if (status === 'Completed' || status === 'Graduated') return 'eemts-cal-pill-grad';
		if (kind === 'workshop') return 'eemts-cal-pill-ws';
		if (kind === 'implementation') return 'eemts-cal-pill-impl';
		return 'eemts-cal-pill-pin';
	}

	function syncAddMenuPermissions() {
		const ctx = (cState.dataProviders && cState.dataProviders.getContext) ? cState.dataProviders.getContext() : {};
		const canAddRecords = Boolean(ctx.canEnterRecords || ctx.isAdmin);

		const addWrap = document.getElementById('eemts-cal-add-wrap');
		if (addWrap) addWrap.style.display = canAddRecords ? '' : 'none';

		const wsItem = document.getElementById('eemts-cal-add-ws')?.closest('li');
		const implItem = document.getElementById('eemts-cal-add-impl')?.closest('li');
		if (wsItem) wsItem.style.display = canAddRecords ? '' : 'none';
		if (implItem) implItem.style.display = canAddRecords ? '' : 'none';
	}

	function openEventOrDayModal(title, eyebrow, eventsList, targetIsoDate) {
		const modalEl = document.getElementById('eemtsCalendarEventModal');
		const titleEl = document.getElementById('eemts-cal-modal-title');
		const eyeEl = document.getElementById('eemts-cal-modal-eyebrow');
		const bodyEl = document.getElementById('eemts-cal-modal-body');
		const footEl = document.getElementById('eemts-cal-modal-footer');
		if (!modalEl || !bodyEl) return;

		const ctx = (cState.dataProviders && cState.dataProviders.getContext) ? cState.dataProviders.getContext() : {};
		const canAddRecords = Boolean(ctx.canEnterRecords || ctx.isAdmin);

		if (eyeEl) eyeEl.textContent = eyebrow || 'MINISTRY SCHEDULE';
		if (titleEl) titleEl.textContent = title || 'Event Details';

		if (!eventsList || !eventsList.length) {
			const quickAddHtml = (canAddRecords && targetIsoDate)
				? '<div class="d-flex flex-wrap justify-content-center gap-2 mt-3">'
					+ '<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold" data-cal-quick-add="workshop" data-cal-quick-date="' + esc(targetIsoDate) + '">+ Schedule Workshop</button>'
					+ '<button type="button" class="btn btn-sm eemts-btn-green fw-semibold" data-cal-quick-add="implementation" data-cal-quick-date="' + esc(targetIsoDate) + '">+ Schedule Implementation</button>'
					+ '</div>'
				: '';
			bodyEl.innerHTML = '<div class="eemts-gov-empty">No events scheduled on this date.' + quickAddHtml + '</div>';
			if (footEl) {
				footEl.innerHTML = '<span></span><button type="button" class="btn btn-sm eemts-btn-outline" data-bs-dismiss="modal">Close</button>';
			}
		} else if (eventsList.length === 1) {
			const ev = eventsList[0];
			bodyEl.innerHTML = ''
				+ '<div class="eemts-gov-record-grid">'
				+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Event Type</span><span class="eemts-gov-record-val">' + esc(ev.kindLabel) + ' (' + esc(ev.status) + ')</span></div>'
				+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Reference Code</span><span class="eemts-gov-record-val eemts-tabular">' + esc(ev.code) + '</span></div>'
				+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Training Program</span><span class="eemts-gov-record-val">' + esc(ev.programName) + '</span></div>'
				+ (ev.nation ? '<div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Nation</span><span class="eemts-gov-record-val">' + renderMiniFlag(ev.nation) + esc(ev.nation) + '</span></div>' : '')
				+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Venue / Location</span><span class="eemts-gov-record-val">' + esc(ev.location || 'Confirmed Venue') + '</span></div>'
				+ '  <div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Dates</span><span class="eemts-gov-record-val eemts-tabular">' + esc(fmtRangeShort(ev.startDate, ev.endDate)) + '</span></div>'
				+ (ev.participants > 0 ? '<div class="eemts-gov-record-row"><span class="eemts-gov-record-lbl">Participants</span><span class="eemts-gov-record-val eemts-tabular">' + Number(ev.participants).toLocaleString() + '</span></div>' : '')
				+ '</div>';

			if (footEl) {
				const canPinRec = Boolean(ctx.canEnterRecords || ctx.canApproveRecords || ctx.isAdmin);
				const pinActionBtn = (canPinRec && ev.code)
					? '<button type="button" class="btn btn-sm ' + (ev.isPinned ? 'eemts-btn-light-blue' : 'eemts-btn-outline') + ' fw-semibold d-inline-flex align-items-center gap-1" id="eemts-cal-toggle-pin-btn" data-pin-code="' + esc(ev.code) + '"><i data-lucide="pin" class="eemts-icon-xs"></i><span>' + (ev.isPinned ? 'Pinned (Unpin)' : 'Mark as Pinned') + '</span></button>'
					: '';
				const jumpBtn = (ev.kind === 'workshop' || ev.kind === 'implementation')
					? '<button type="button" class="btn btn-sm eemts-btn-primary fw-semibold" id="eemts-cal-jump-record-btn" data-jump-kind="' + esc(ev.kind) + '" data-jump-code="' + esc(ev.code) + '">Open in ' + (ev.kind === 'workshop' ? 'Workshops' : 'Implementations') + '</button>'
					: '';
				footEl.innerHTML = '<div class="d-flex align-items-center gap-2 flex-wrap">' + pinActionBtn + jumpBtn + '</div><button type="button" class="btn btn-sm eemts-btn-outline" data-bs-dismiss="modal">Close</button>';
			}
		} else {
			bodyEl.innerHTML = '<div class="d-flex flex-column gap-2">' + eventsList.map(function (ev) {
				return '<div class="eemts-cal-event-card p-3" data-cal-inspect-id="' + esc(ev.id) + '" role="button" tabindex="0">'
					+ '<div class="d-flex justify-content-between align-items-center mb-1">'
					+ '  <strong class="small text-dark">' + esc(ev.title) + '</strong>'
					+ '  <span class="eemts-cal-code-pill eemts-tabular">' + esc(ev.code) + '</span>'
					+ '</div>'
					+ '<div class="eemts-card-sub">' + renderMiniFlag(ev.nation) + esc(ev.nation || '') + (ev.nation ? ' · ' : '') + esc(ev.programName) + ' · ' + esc(ev.status) + '</div>'
					+ '</div>';
			}).join('') + '</div>';
			if (footEl) {
				footEl.innerHTML = '<span></span><button type="button" class="btn btn-sm eemts-btn-outline" data-bs-dismiss="modal">Close</button>';
			}
		}

		if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
		if (window.bootstrap) {
			bootstrap.Modal.getOrCreateInstance(modalEl).show();
		}
	}

	function buildDateIndex(events) {
		const byDate = {};
		events.forEach(function (ev) {
			expandEventDates(ev).forEach(function (iso, dayIdx) {
				if (!byDate[iso]) byDate[iso] = [];
				byDate[iso].push({ ev: ev, isContinuation: dayIdx > 0 });
			});
		});
		return byDate;
	}

	function renderMonthView(events, cursor, todayIso) {
		const y = cursor.getFullYear();
		const m = cursor.getMonth();
		const firstOfMonth = new Date(y, m, 1);
		const lastOfMonth = new Date(y, m + 1, 0);
		const gridStart = startOfWeekMonday(firstOfMonth);
		const byDate = buildDateIndex(events);

		const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
		const headHtml = '<div class="eemts-cal-wk-row">' + weekdays.map(function (w) {
			return '<div class="eemts-cal-wk-cell">' + w + '</div>';
		}).join('') + '</div>';

		const neededCells = (gridStart.getDate() > 24 && lastOfMonth.getDate() >= 30) ? 42 : 35;
		const cells = [];

		for (let i = 0; i < neededCells; i++) {
			const dt = addDays(gridStart, i);
			const iso = toIsoDate(dt);
			const inCurMonth = dt.getMonth() === m;
			const isToday = iso === todayIso;
			const dayEntries = byDate[iso] || [];
			const visible = dayEntries.slice(0, 3);
			const extraCount = dayEntries.length - visible.length;

			const pillsHtml = visible.map(function (entry) {
				const ev = entry.ev;
				const tagTxt = (ev.kind === 'implementation' && ev.endDate === iso && ev.startDate !== iso)
					? 'GRAD'
					: (ev.nation ? ev.nation.slice(0, 3).toUpperCase() : ev.kindLabel.slice(0, 3).toUpperCase());
				const pinIconHtml = ev.isPinned ? '<i data-lucide="pin" class="eemts-icon-xs flex-shrink-0"></i>' : '';
				return '<button type="button" class="eemts-cal-pill-item ' + eventPillClass(ev.kind, ev.status, ev.isPinned) + (entry.isContinuation ? ' is-cont' : '') + '" data-cal-ev-id="' + esc(ev.id) + '" title="' + esc(ev.title + ' (' + ev.programName + ')') + '">'
					+ pinIconHtml
					+ '<span class="eemts-cal-pill-txt">' + esc(ev.title) + '</span>'
					+ '<span class="eemts-cal-pill-tag eemts-tabular">' + esc(tagTxt) + '</span>'
					+ '</button>';
			}).join('');

			const moreHtml = extraCount > 0
				? '<button type="button" class="eemts-cal-more-link" data-cal-day-iso="' + iso + '">' + extraCount + ' more...</button>'
				: '';

			cells.push(
				'<div class="eemts-cal-cell' + (inCurMonth ? '' : ' is-outside') + (isToday ? ' is-today' : '') + '" data-cal-cell-iso="' + iso + '">'
				+ '  <div class="eemts-cal-cell-top">'
				+ '    <button type="button" class="eemts-cal-day-badge eemts-tabular" data-cal-day-iso="' + iso + '">' + dt.getDate() + '</button>'
				+ '  </div>'
				+ '  <div class="eemts-cal-cell-events">' + pillsHtml + moreHtml + '</div>'
				+ '</div>'
			);
		}

		return headHtml + '<div class="eemts-cal-month-grid">' + cells.join('') + '</div>';
	}

	function renderWeekView(events, cursor, todayIso) {
		const wkStart = startOfWeekMonday(cursor);
		const byDate = buildDateIndex(events);

		const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
		const headHtml = '<div class="eemts-cal-wk-row">' + weekdays.map(function (w) {
			return '<div class="eemts-cal-wk-cell">' + w + '</div>';
		}).join('') + '</div>';

		const cells = [];
		for (let i = 0; i < 7; i++) {
			const dt = addDays(wkStart, i);
			const iso = toIsoDate(dt);
			const isToday = iso === todayIso;
			const dayEntries = byDate[iso] || [];

			const pillsHtml = dayEntries.length
				? dayEntries.map(function (entry) {
					const ev = entry.ev;
					const tagTxt = (ev.kind === 'implementation' && ev.endDate === iso && ev.startDate !== iso)
						? 'GRAD'
						: (ev.nation ? ev.nation.slice(0, 3).toUpperCase() : ev.kindLabel.slice(0, 3).toUpperCase());
					const pinIconHtml = ev.isPinned ? '<i data-lucide="pin" class="eemts-icon-xs flex-shrink-0"></i>' : '';
					return '<button type="button" class="eemts-cal-pill-item ' + eventPillClass(ev.kind, ev.status, ev.isPinned) + (entry.isContinuation ? ' is-cont' : '') + '" data-cal-ev-id="' + esc(ev.id) + '" title="' + esc(ev.title + ' (' + ev.programName + ')') + '">'
						+ pinIconHtml
						+ '<span class="eemts-cal-pill-txt">' + esc(ev.title) + '</span>'
						+ '<span class="eemts-cal-pill-tag eemts-tabular">' + esc(tagTxt) + '</span>'
						+ '</button>';
				}).join('')
				: '<div class="text-muted text-center py-4" style="font-size:0.74rem;">&mdash;</div>';

			cells.push(
				'<div class="eemts-cal-cell is-week-cell' + (isToday ? ' is-today' : '') + '" data-cal-cell-iso="' + iso + '">'
				+ '  <div class="eemts-cal-cell-top">'
				+ '    <button type="button" class="eemts-cal-day-badge eemts-tabular" data-cal-day-iso="' + iso + '">' + dt.getDate() + '</button>'
				+ '  </div>'
				+ '  <div class="eemts-cal-cell-events">' + pillsHtml + '</div>'
				+ '</div>'
			);
		}
		return headHtml + '<div class="eemts-cal-month-grid is-week-grid">' + cells.join('') + '</div>';
	}

	function renderAgendaView(events, cursor) {
		const ym = cursor.getFullYear() + '-' + pad2(cursor.getMonth() + 1);
		const monthEvents = events.filter(function (ev) {
			return ev.startDate.indexOf(ym) === 0;
		});
		const targetList = monthEvents.length ? monthEvents : events.slice(0, 30);

		if (!targetList.length) {
			return '<div class="p-4"><div class="eemts-gov-empty">No ministry events match the current filter.</div></div>';
		}

		const rowsHtml = [];
		for (let i = 0; i < targetList.length; i++) {
			const ev = targetList[i];
			const sDt = parseIsoDate(ev.startDate);
			const eDt = parseIsoDate(ev.endDate || ev.startDate);
			const durDays = (sDt && eDt) ? Math.max(1, Math.round((eDt - sDt) / 86400000) + 1) : 1;
			const barPct = Math.min(100, Math.max(18, durDays * 14));
			const durText = durDays === 1 ? '1 day' : (durDays + ' days');
			const dateBadge = fmtRangeShort(ev.startDate, ev.endDate);
			const pinMark = ev.isPinned
				? '<span class="eemts-badge-gold d-inline-flex align-items-center gap-1"><i data-lucide="pin" class="eemts-icon-xs"></i>Pinned</span>'
				: '';

			rowsHtml.push(
				'<div class="eemts-cal-agenda-row' + (ev.isPinned ? ' is-pinned-row' : '') + '" data-cal-ev-id="' + esc(ev.id) + '" role="button" tabindex="0">'
				+ '<div class="d-flex flex-wrap justify-content-between align-items-center gap-2">'
				+ '  <div class="d-flex align-items-center gap-3 flex-wrap">'
				+ '    <span class="eemts-cal-agenda-date eemts-tabular">' + esc(dateBadge) + '</span>'
				+ '    <strong class="text-dark">' + esc(ev.title) + '</strong>'
				+      pinMark
				+ '  </div>'
				+ '  <div class="d-flex align-items-center gap-2">'
				+      (ev.nation ? '<span class="small fw-semibold text-dark">' + renderMiniFlag(ev.nation) + esc(ev.nation) + '</span>' : '')
				+ '    <span class="eemts-cal-prog-pill"><span>' + esc(ev.programName) + '</span></span>'
				+ '    <button type="button" class="btn btn-sm eemts-cal-pin-icon-btn' + (ev.isPinned ? ' is-pinned' : '') + '" data-cal-quick-pin="' + esc(ev.code) + '" title="' + (ev.isPinned ? 'Unpin event' : 'Mark event as pinned') + '" aria-label="Toggle Pin"><i data-lucide="pin" class="eemts-icon-xs"></i></button>'
				+ '  </div>'
				+ '</div>'
				+ '<div class="eemts-cal-proportional-bar-row mt-2">'
				+ '  <div class="eemts-cal-proportional-track"><div class="eemts-cal-proportional-fill" style="width:' + barPct + '%;background:' + esc(ev.brandPrimary || '#003595') + ';"></div></div>'
				+ '  <span class="small text-muted eemts-tabular">' + esc(durText) + '</span>'
				+ '</div>'
				+ '</div>'
			);

			if (i + 1 < targetList.length) {
				const nextEv = targetList[i + 1];
				const nextStart = parseIsoDate(nextEv.startDate);
				if (eDt && nextStart) {
					const gapDays = Math.round((nextStart - eDt) / 86400000) - 1;
					if (gapDays >= 3) {
						rowsHtml.push('<div class="eemts-cal-gap-divider"><span>Open schedule window &middot; ' + gapDays + ' days available</span></div>');
					}
				}
			}
		}

		return '<div class="p-3 p-md-4 d-flex flex-column gap-2">' + rowsHtml.join('') + '</div>';
	}

	function renderCalendar() {
		const canvas = document.getElementById('eemts-calendar-canvas');
		if (!canvas) return;

		const now = new Date();
		now.setHours(0, 0, 0, 0);
		const todayIso = toIsoDate(now);
		if (!cState.cursorDate) {
			cState.cursorDate = new Date(now.getFullYear(), now.getMonth(), 1);
		}

		syncAddMenuPermissions();
		const swEl = document.getElementById('eemts-cal-view-switcher');
		if (swEl) { swEl.querySelectorAll('[data-cal-view-mode]').forEach(function (b) { b.classList.toggle('is-active', b.getAttribute('data-cal-view-mode') === cState.viewMode); }); }
		const cursor = cState.cursorDate;
		const filtered = getFilteredEvents();

		const tileMon = document.getElementById('eemts-cal-tile-mon');
		const tileDay = document.getElementById('eemts-cal-tile-day');
		const monthHead = document.getElementById('eemts-cal-month-heading');
		const rangeSub = document.getElementById('eemts-cal-range-sub');

		if (tileMon) tileMon.textContent = now.toLocaleDateString('en-US', { month: 'short' }).toUpperCase();
		if (tileDay) tileDay.textContent = pad2(now.getDate());
		if (monthHead) monthHead.textContent = cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

		if (rangeSub) {
			if (cState.viewMode === 'week') {
				const ws = startOfWeekMonday(cursor);
				const we = addDays(ws, 6);
				rangeSub.textContent = fmtRangeShort(toIsoDate(ws), toIsoDate(we));
				rangeSub.style.display = '';
			} else {
				rangeSub.textContent = '';
				rangeSub.style.display = 'none';
			}
		}

		const allUnfiltered = cState.eventsCache || [];
		const cntAllEl = document.getElementById('eemts-cal-cnt-all');
		const cntWsEl = document.getElementById('eemts-cal-cnt-ws');
		const cntImplEl = document.getElementById('eemts-cal-cnt-impl');
		const cntPinEl = document.getElementById('eemts-cal-cnt-pin');
		if (cntAllEl) cntAllEl.textContent = '(' + allUnfiltered.length + ')';
		if (cntWsEl) cntWsEl.textContent = '(' + allUnfiltered.filter(function (x) { return x.kind === 'workshop'; }).length + ')';
		if (cntImplEl) cntImplEl.textContent = '(' + allUnfiltered.filter(function (x) { return x.kind === 'implementation'; }).length + ')';
		if (cntPinEl) cntPinEl.textContent = '(' + allUnfiltered.filter(function (x) { return Boolean(x.isPinned); }).length + ')';


		if (cState.viewMode === 'week') {
			canvas.innerHTML = renderWeekView(filtered, cursor, todayIso);
		} else if (cState.viewMode === 'agenda') {
			canvas.innerHTML = renderAgendaView(filtered, cursor);
		} else {
			canvas.innerHTML = renderMonthView(filtered, cursor, todayIso);
		}
		if (window.lucide && window.lucide.createIcons) window.lucide.createIcons();
	}

	function bindEvents() {
		const filterBar = document.getElementById('eemts-cal-filter-tabs');
		if (filterBar) {
			filterBar.addEventListener('click', function (e) {
				const btn = e.target.closest('[data-cal-filter]');
				if (!btn) return;
				cState.typeFilter = btn.getAttribute('data-cal-filter') || 'all';
				filterBar.querySelectorAll('[data-cal-filter]').forEach(function (b) {
					b.classList.toggle('is-active', b === btn);
				});
				renderCalendar();
			});
		}

		const statusSel = document.getElementById('eemts-cal-status-filter');
		if (statusSel) {
			statusSel.addEventListener('change', function () {
				cState.statusFilter = statusSel.value || 'all';
				renderCalendar();
			});
		}

		const searchInp = document.getElementById('eemts-cal-search');
		if (searchInp) {
			searchInp.addEventListener('input', function () {
				cState.searchQuery = searchInp.value || '';
				renderCalendar();
			});
		}

		document.getElementById('eemts-cal-prev-btn')?.addEventListener('click', function () {
			const cur = cState.cursorDate || new Date();
			if (cState.viewMode === 'week') {
				cState.cursorDate = addDays(cur, -7);
			} else {
				cState.cursorDate = new Date(cur.getFullYear(), cur.getMonth() - 1, 1);
			}
			renderCalendar();
		});

		document.getElementById('eemts-cal-next-btn')?.addEventListener('click', function () {
			const cur = cState.cursorDate || new Date();
			if (cState.viewMode === 'week') {
				cState.cursorDate = addDays(cur, 7);
			} else {
				cState.cursorDate = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
			}
			renderCalendar();
		});

		document.getElementById('eemts-cal-today-tile')?.addEventListener('click', function () { document.getElementById('eemts-cal-today-btn')?.click(); });
		document.getElementById('eemts-cal-today-btn')?.addEventListener('click', function () {
			const now = new Date();
			cState.cursorDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
			renderCalendar();
		});

		const viewSwitcher = document.getElementById('eemts-cal-view-switcher');
		const syncCalViewButtons = (mode) => {
			if (viewSwitcher) {
				viewSwitcher.querySelectorAll('[data-cal-view-mode]').forEach(function (b) {
					b.classList.toggle('is-active', b.getAttribute('data-cal-view-mode') === mode);
				});
			}
		};
		if (viewSwitcher) {
			viewSwitcher.addEventListener('click', function (e) {
				const btn = e.target.closest('[data-cal-view-mode]');
				if (!btn) return;
				cState.viewMode = btn.getAttribute('data-cal-view-mode') || 'month';
				syncCalViewButtons(cState.viewMode);
				renderCalendar();
			});
		}

		document.getElementById('eemts-cal-add-ws')?.addEventListener('click', function () {
			document.getElementById('btn-hero-add-ws')?.click();
		});
		document.getElementById('eemts-cal-add-impl')?.addEventListener('click', function () {
			document.getElementById('btn-hero-add-impl')?.click();
		});
		
		const canvas = document.getElementById('eemts-calendar-canvas');
		if (canvas) {
			canvas.addEventListener('click', function (e) {
				const qPinBtn = e.target.closest('[data-cal-quick-pin]');
				if (qPinBtn) {
					e.stopPropagation();
					const pCode = qPinBtn.getAttribute('data-cal-quick-pin');
					if (pCode && typeof window.EEMTS_togglePinnedRecord === 'function') {
						window.EEMTS_togglePinnedRecord(pCode);
					}
					return;
				}
				const evBtn = e.target.closest('[data-cal-ev-id]');
				if (evBtn) {
					e.stopPropagation();
					const id = evBtn.getAttribute('data-cal-ev-id');
					const found = cState.eventsCache.find(function (x) { return x.id === id; });
					if (found) {
						openEventOrDayModal(found.title, found.kindLabel.toUpperCase(), [found], found.startDate);
					}
					return;
				}
				const dayEl = e.target.closest('[data-cal-day-iso], [data-cal-cell-iso]');
				if (dayEl) {
					const iso = dayEl.getAttribute('data-cal-day-iso') || dayEl.getAttribute('data-cal-cell-iso');
					const byDate = buildDateIndex(getFilteredEvents());
					const matches = (byDate[iso] || []).map(function (entry) { return entry.ev; });
					const dt = parseIsoDate(iso);
					const lbl = dt ? dt.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) : iso;
					openEventOrDayModal(lbl, 'SCHEDULED EVENTS', matches, iso);
				}
			});
		}

		const modalBody = document.getElementById('eemts-cal-modal-body');
		if (modalBody) {
			modalBody.addEventListener('click', function (e) {
				const qAdd = e.target.closest('[data-cal-quick-add]');
				if (qAdd) {
					const kind = qAdd.getAttribute('data-cal-quick-add');
					const qDate = qAdd.getAttribute('data-cal-quick-date') || '';
					if (window.bootstrap) {
						bootstrap.Modal.getInstance(document.getElementById('eemtsCalendarEventModal'))?.hide();
					}
					if (kind === 'workshop') {
						document.getElementById('btn-hero-add-ws')?.click();
						const wsStart = document.getElementById('ws-start');
						if (wsStart && qDate) wsStart.value = qDate;
					} else {
						document.getElementById('btn-hero-add-impl')?.click();
						const imStart = document.getElementById('impl-start');
						if (imStart && qDate) imStart.value = qDate;
					}
					return;
				}
				const card = e.target.closest('[data-cal-inspect-id]');
				if (!card) return;
				const id = card.getAttribute('data-cal-inspect-id');
				const found = cState.eventsCache.find(function (x) { return x.id === id; });
				if (found) {
					openEventOrDayModal(found.title, found.kindLabel.toUpperCase(), [found], found.startDate);
				}
			});
		}

		const modalFooter = document.getElementById('eemts-cal-modal-footer');
		if (modalFooter) {
			modalFooter.addEventListener('click', function (e) {
				const pinModalBtn = e.target.closest('#eemts-cal-toggle-pin-btn');
				if (pinModalBtn) {
					const pCode = pinModalBtn.getAttribute('data-pin-code') || '';
					pinModalBtn.disabled = true;
					if (pCode && typeof window.EEMTS_togglePinnedRecord === 'function') {
						window.EEMTS_togglePinnedRecord(pCode).then(function (nowPinned) {
							pinModalBtn.disabled = false;
							pinModalBtn.className = 'btn btn-sm ' + (nowPinned ? 'eemts-btn-light-blue' : 'eemts-btn-outline') + ' fw-semibold d-inline-flex align-items-center gap-1';
							const lbl = pinModalBtn.querySelector('span');
							if (lbl) lbl.textContent = nowPinned ? 'Pinned (Unpin)' : 'Mark as Pinned';
						});
					}
					return;
				}
				const jumpBtn = e.target.closest('#eemts-cal-jump-record-btn');
				if (!jumpBtn) return;
				const kind = jumpBtn.getAttribute('data-jump-kind');
				const code = jumpBtn.getAttribute('data-jump-code') || '';
				if (window.bootstrap) {
					bootstrap.Modal.getInstance(document.getElementById('eemtsCalendarEventModal'))?.hide();
				}
				const tabId = kind === 'workshop' ? 'tab-btn-workshops' : 'tab-btn-implementations';
				const searchId = kind === 'workshop' ? 'ws-search' : 'impl-search';
				const tabEl = document.getElementById(tabId);
				if (tabEl && window.bootstrap) bootstrap.Tab.getOrCreateInstance(tabEl).show();
				const sInp = document.getElementById(searchId);
				if (sInp) { sInp.value = code; sInp.dispatchEvent(new Event('input')); }
			});
		}

		const calTabBtn = document.getElementById('tab-btn-calendar');
		if (calTabBtn) {
			calTabBtn.addEventListener('shown.bs.tab', function () {
				if (window.EEMTS_GovernanceHub && typeof window.EEMTS_GovernanceHub.ensureLoaded === 'function') {
					window.EEMTS_GovernanceHub.ensureLoaded();
				}
				renderCalendar();
			});
		}
	}

	if (window.EEMTS_registerModuleVersion) window.EEMTS_registerModuleVersion('calendar-hub', '6.9.1');
	window.EEMTS_CalendarHub = {
		init: function (providers) {
			cState.dataProviders = providers || cState.dataProviders;
			if (!cState.initialized) {
				bindEvents();
				cState.initialized = true;
			}
			renderCalendar();
		},
		refresh: function () {
			renderCalendar();
		},
		jumpToDate: function (isoOrYear) {
			const raw = String(isoOrYear || '').trim();
			if (!raw || raw === 'ALL') return;
			const dt = raw.length === 4 ? new Date(Number(raw), 0, 1) : parseIsoDate(raw);
			if (dt && !Number.isNaN(dt.getTime())) {
				cState.cursorDate = dt;
				renderCalendar();
			}
		},
	};
})();
