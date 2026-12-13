window.EEMTS_Analytics = (() => {
	const charts = {
		line: null,
		status: null,
		church: null,
		compare: null,
	};

	let currentSortKey = 'score';
	let activeGaugeMode = 'activation';
	let lastRankedRows = [];
	let lastGaugeMetrics = null;
	let onNationDrilldownFn = null;

	const centerTextPlugin = {
		id: 'eemtsCenterText',
		afterDraw(chart) {
			const opts = chart.config.options?.plugins?.eemtsCenterText;
			if (!opts || !opts.text) return;
			const { ctx, chartArea } = chart;
			if (!chartArea) return;
			const cx = (chartArea.left + chartArea.right) / 2;
			const cy = (chartArea.top + chartArea.bottom) / 2;
			ctx.save();
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			ctx.fillStyle = '#231f20';
			ctx.font = '700 21px "Open Sans"';
			ctx.fillText(opts.text, cx, cy - 7);
			if (opts.sub) {
				ctx.fillStyle = '#7b858b';
				ctx.font = '500 11px "Open Sans"';
				ctx.fillText(opts.sub, cx, cy + 13);
			}
			ctx.restore();
		},
	};

	function categorizeObstacle(rawText) {
		const clean = String(rawText || '').trim();
		if (!clean) return '';
		const t = clean.toLowerCase();
		if (t.includes('book') || /\babs?\b/.test(t) || t.includes('stock') || t.includes('material') || t.includes('print') || t.includes('manual')) {
			return 'Insufficient Ministry Materials';
		}
		if (t.includes('teacher') || t.includes('pastor') || t.includes('leader') || t.includes('travel') || t.includes('sick') || t.includes('busy') || t.includes('time') || t.includes('transfer')) {
			return 'Teacher / Leadership Availability';
		}
		if (t.includes('fund') || t.includes('money') || t.includes('financ') || t.includes('budget') || t.includes('cost')) {
			return 'Financial / Funding Constraints';
		}
		if (t.includes('school') || t.includes('exam') || t.includes('holiday') || t.includes('vacation') || t.includes('term')) {
			return 'School Calendar / Holidays';
		}
		return clean.charAt(0).toUpperCase() + clean.slice(1);
	}

	function parseSafeMonth(dateStr) {
		if (!dateStr) return -1;
		const d = new Date(dateStr);
		return Number.isNaN(d.getTime()) ? -1 : d.getMonth();
	}

	/**
	 * Renders the 15-segment rounded semi-circle SVG gauge in official EEI Blue (#003595).
	 */
	function renderSegmentedGaugeSvg(pct, subText) {
		const wrap = document.getElementById('eemts-segmented-gauge');
		if (!wrap) return;

		const totalSegs = 15;
		const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
		const activeSegs = Math.round((clamped / 100) * totalSegs);
		const cx = 120;
		const cy = 112;
		const rInner = 68;
		const rOuter = 94;

		let segsSvg = '';
		for (let i = 0; i < totalSegs; i++) {
			const angleDeg = 180 - (i * (180 / (totalSegs - 1)));
			const rad = (angleDeg * Math.PI) / 180;
			const x1 = (cx + rInner * Math.cos(rad)).toFixed(1);
			const y1 = (cy - rInner * Math.sin(rad)).toFixed(1);
			const x2 = (cx + rOuter * Math.cos(rad)).toFixed(1);
			const y2 = (cy - rOuter * Math.sin(rad)).toFixed(1);
			const isActive = i < activeSegs;
			const stroke = isActive ? '#003595' : '#e6edf5';
			segsSvg += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="10" stroke-linecap="round"/>`;
		}

		wrap.innerHTML = `
			<svg viewBox="0 0 240 132" width="232" height="128" role="img" aria-label="${pct}%">
				${segsSvg}
				<text x="120" y="96" text-anchor="middle" fill="#231f20" font-family="'Open Sans'" font-size="28" font-weight="700">${Number(pct).toLocaleString()}%</text>
				<text x="120" y="117" text-anchor="middle" fill="#7b858b" font-family="'Open Sans'" font-size="11.5" font-weight="600">${window.EEMTS_UI.escapeHtml(subText)}</text>
			</svg>
		`;
	}

	function updateGaugeCard() {
		if (!lastGaugeMetrics) return;
		const m = lastGaugeMetrics[activeGaugeMode] || lastGaugeMetrics.activation;
		const titleEl = document.getElementById('eemts-gauge-title');
		const subEl = document.getElementById('eemts-gauge-sub');
		const noteEl = document.getElementById('eemts-gauge-note');
		if (titleEl) titleEl.textContent = m.title;
		if (subEl) subEl.textContent = m.sub;
		if (noteEl) noteEl.textContent = m.note;
		renderSegmentedGaugeSvg(m.pct, m.centerSub);
	}

	function wireStaticControls({ onNationDrilldown } = {}) {
		onNationDrilldownFn = onNationDrilldown || null;

		const formulaBtn = document.getElementById('btn-lb-formula-toggle');
		if (formulaBtn && !formulaBtn.dataset.bound) {
			formulaBtn.dataset.bound = '1';
			formulaBtn.addEventListener('click', () => {
				const bar = document.getElementById('eemts-lb-formula-bar');
				if (bar) bar.style.display = bar.style.display === 'none' ? 'block' : 'none';
			});
		}

		const exportBtn = document.getElementById('btn-export-leaderboard');
		if (exportBtn && !exportBtn.dataset.bound) {
			exportBtn.dataset.bound = '1';
			exportBtn.addEventListener('click', () => {
				if (!lastRankedRows.length) return;
				const headers = ['Rank', 'Nation', 'Churches_Implementing', 'Ongoing_Taught', 'Graduated', 'Completed_Workshops', 'Overdue_Graduations', 'Performance_Index'];
				const sortedExport = [...lastRankedRows].sort((a, b) => (b[currentSortKey] ?? 0) - (a[currentSortKey] ?? 0));
				const lines = [headers.join(',')];
				sortedExport.forEach((r, i) => {
					lines.push([i + 1, `"${r.nation}"`, r.chImpl, r.beingTaught, r.graduated, r.ws, r.dueGrad, r.score].join(','));
				});
				const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
				const a = document.createElement('a');
				a.href = URL.createObjectURL(blob);
				a.download = 'eemts-top10-leaderboard.csv';
				a.click();
			});
		}

		document.querySelectorAll('.eemts-lb-sort-btn').forEach((btn) => {
			if (btn.dataset.bound) return;
			btn.dataset.bound = '1';
			btn.addEventListener('click', () => {
				currentSortKey = btn.getAttribute('data-sort') || 'score';
				document.querySelectorAll('.eemts-lb-sort-btn').forEach((b) => b.classList.remove('active'));
				btn.classList.add('active');
				renderLeaderboardTableAndPodium(lastRankedRows);
			});
		});

		document.querySelectorAll('.eemts-gauge-tab').forEach((btn) => {
			if (btn.dataset.bound) return;
			btn.dataset.bound = '1';
			btn.addEventListener('click', () => {
				activeGaugeMode = btn.getAttribute('data-gauge') || 'activation';
				document.querySelectorAll('.eemts-gauge-tab').forEach((b) => b.classList.remove('active'));
				btn.classList.add('active');
				updateGaugeCard();
			});
		});
	}


	function animateCounter(el, targetVal, suffix = '') {
		if (!el) return;
		const end = Math.max(0, Number(targetVal) || 0);
		const start = Number(el.dataset.prevNum ?? 0);
		el.dataset.prevNum = String(end);
		if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
			el.textContent = end.toLocaleString() + suffix;
			return;
		}
		if (start === end) {
			el.textContent = end.toLocaleString() + suffix;
			return;
		}
		const duration = 450;
		const t0 = performance.now();
		const step = (now) => {
			const progress = Math.min(1, (now - t0) / duration);
			const eased = 1 - Math.pow(1 - progress, 3);
			const current = Math.round(start + (end - start) * eased);
			el.textContent = current.toLocaleString() + suffix;
			if (progress < 1) requestAnimationFrame(step);
		};
		requestAnimationFrame(step);
	}

	function render({ workshops, implementations, inventory, categoryLabels, scopeLabel, periodLabel, activeProgramId }) {
		const tr = (s) => (window.EEMTS_I18N ? window.EEMTS_I18N.d(s) : s);
		const esc = (s) => (window.EEMTS_UI ? window.EEMTS_UI.escapeHtml(s) : String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]));

		const periodPill = document.getElementById('eemts-analytics-period-pill');
		if (periodPill) periodPill.innerHTML = `<i data-lucide="calendar" class="eemts-icon-xs me-1"></i> ${esc(periodLabel || 'All Time')}`;

		const heading = document.getElementById('eemts-analytics-heading');
		if (heading) heading.textContent = `${scopeLabel} Ministry`;

		const wsList = workshops || [];
		const implList = implementations || [];

		const activeWs = wsList.filter((w) => w.status !== 'Cancelled');
		const completedWs = activeWs.filter((w) => w.status === 'Completed');
		const leadersTrained = completedWs.reduce((s, w) => s + (Number(w.participants) || 0), 0);
		const churchesTrained = completedWs.reduce((s, w) => s + (Number(w.churches) || 0), 0);
		const storiesCount = [...activeWs, ...implList].reduce((s, r) => s + (Number(r.storyCount) || 0), 0);

		const ongoingImpl = implList.filter((i) => i.status === 'Currently Ongoing');
		const gradImpl = implList.filter((i) => i.status === 'Graduated');
		const ongoingReached = ongoingImpl.reduce((s, i) => s + (Number(i.targetChildren) || 0), 0);
		const gradReached = gradImpl.reduce((s, i) => s + (Number(i.gradChildren) || 0), 0);
		const reachedCount = ongoingReached + gradReached;
		const abImplGiven = implList.filter((i) => i.status !== 'Halted').reduce((s, i) => s + (Number(i.abIssued) || 0), 0);
		const wsCompRate = activeWs.length > 0 ? Math.round((completedWs.length / activeWs.length) * 100) : 0;

		// 1. Four Minimalist Interactive Top KPI Cards (Monochrome Line Icon + Open Sans Tabular Value + Muted Caption)
		const kpiRow = document.getElementById('eemts-kpi-row');
		if (kpiRow) {
			const top4 = [
				{ key: 'ws',  icon: 'presentation',    value: activeWs.length, label: `Active workshops (${completedWs.length} completed)`, tab: 'tab-btn-workshops' },
				{ key: 'ldr', icon: 'users',           value: leadersTrained,  label: `${categoryLabels.participant_term} equipped`,        tab: 'tab-btn-workshops' },
				{ key: 'chr', icon: 'building-2',      value: churchesTrained, label: 'Local churches mobilized',                           tab: 'tab-btn-implementations' },
				{ key: 'rch', icon: 'book-open-check', value: reachedCount,    label: `${categoryLabels.reached_label} (${storiesCount} stories)`, tab: 'tab-btn-implementations' },
			];
			const existingVals = {};
			kpiRow.querySelectorAll('[data-kpi-key]').forEach((node) => {
				existingVals[node.getAttribute('data-kpi-key')] = Number(node.dataset.prevNum ?? 0);
			});
			kpiRow.innerHTML = top4.map((c) => `
				<div class="col-6 col-md-3">
					<button type="button" class="eemts-mini-kpi w-100 text-start" data-kpi-tab="${c.tab}" title="View details">
						<div class="eemts-mini-kpi-icon"><i data-lucide="${c.icon}" class="eemts-icon-md"></i></div>
						<div class="eemts-mini-kpi-val" data-kpi-key="${c.key}" data-prev-num="${existingVals[c.key] ?? 0}">${Number(c.value).toLocaleString()}</div>
						<div class="eemts-mini-kpi-lbl">${esc(tr(c.label))}</div>
					</button>
				</div>
			`).join('');
			top4.forEach((c) => {
				const valEl = kpiRow.querySelector(`[data-kpi-key="${c.key}"]`);
				if (valEl) animateCounter(valEl, c.value);
			});
			kpiRow.querySelectorAll('[data-kpi-tab]').forEach((btn) => {
				btn.addEventListener('click', () => {
					const kKey = btn.querySelector('[data-kpi-key]')?.getAttribute('data-kpi-key') || 'ws';
					if (window.EEMTS_Drilldown && typeof window.EEMTS_Drilldown.open === 'function') {
						window.EEMTS_Drilldown.open({ kind: 'kpi', kpiKey: kKey });
						return;
					}
					const tId = btn.getAttribute('data-kpi-tab');
					const tabBtn = tId ? document.getElementById(tId) : null;
					if (tabBtn && window.bootstrap) bootstrap.Tab.getOrCreateInstance(tabBtn).show();
				});
			});
		}

		// Primary Trajectory Card Momentum Headlines (Distinct from Top 4 KPI Cards)
		const monthNamesShort = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
		const monthlyCombined = Array(12).fill(0);
		completedWs.forEach((w) => {
			const m = parseSafeMonth(w.startDate);
			if (m >= 0) monthlyCombined[m] += Number(w.participants) || 0;
		});
		implList.forEach((i) => {
			const m = parseSafeMonth(i.distDate || i.startDate);
			if (m >= 0) {
				if (i.status === 'Graduated') monthlyCombined[m] += Number(i.gradChildren) || 0;
				else if (i.status === 'Currently Ongoing') monthlyCombined[m] += Number(i.targetChildren) || 0;
			}
		});
		const peakMonthVal = Math.max(...monthlyCombined);
		const peakMonthIdx = peakMonthVal > 0 ? monthlyCombined.indexOf(peakMonthVal) : -1;

		const lp = document.getElementById('traj-lbl-primary');
		const vp = document.getElementById('traj-val-primary');
		const pp = document.getElementById('traj-pct-primary');
		const ls = document.getElementById('traj-lbl-secondary');
		const vs = document.getElementById('traj-val-secondary');
		const ps = document.getElementById('traj-pct-secondary');
		if (lp) lp.textContent = 'Peak Activity Month';
		if (vp) vp.textContent = peakMonthIdx >= 0 ? monthNamesShort[peakMonthIdx] : '—';
		if (pp) pp.textContent = peakMonthVal > 0 ? `${peakMonthVal.toLocaleString()} peak impact` : 'No monthly peak yet';
		if (ls) ls.textContent = 'Workshop Completion Rate';
		if (vs) animateCounter(vs, wsCompRate, '%');
		const gradShare = reachedCount > 0 ? Math.round((gradReached / reachedCount) * 100) : 0;
		if (ps) ps.textContent = reachedCount > 0 ? `${gradShare}% graduated` : `${ongoingImpl.length} ongoing`;

		// 2. Right Rail Card A: Story Tracker (Tracks Stories Submitted Across Training Events)
		const wsStories = activeWs.reduce((s, w) => s + (Number(w.storyCount) || 0), 0);
		const wsWithStories = completedWs.filter((w) => Number(w.storyCount) > 0).length;
		const implStories = implList.reduce((s, i) => s + (Number(i.storyCount) || 0), 0);
		const implWithStories = gradImpl.filter((i) => Number(i.storyCount) > 0).length;

		const totalDoneEvents = completedWs.length + gradImpl.length;
		const totalEventsWithStories = wsWithStories + implWithStories;
		const missingStoryEvents = Math.max(0, totalDoneEvents - totalEventsWithStories);
		const coveragePct = totalDoneEvents > 0 ? Math.min(100, Math.round((totalEventsWithStories / totalDoneEvents) * 100)) : 0;

		const stStatus = document.getElementById('eemts-story-status-text');
		const stFill = document.getElementById('eemts-story-coverage-fill');
		const stHead = document.getElementById('eemts-story-total-headline');
		const stPct = document.getElementById('eemts-story-coverage-pct');
		const stWsCnt = document.getElementById('eemts-story-ws-count');
		const stWsSub = document.getElementById('eemts-story-ws-sub');
		const stImplCnt = document.getElementById('eemts-story-impl-count');
		const stImplSub = document.getElementById('eemts-story-impl-sub');

		if (stStatus) {
			const missingWs = Math.max(0, completedWs.length - wsWithStories);
			const missingImpl = Math.max(0, gradImpl.length - implWithStories);
			if (totalDoneEvents === 0) {
				stStatus.textContent = 'No completed training events in this period';
			} else if (missingStoryEvents > 0) {
				const parts = [];
				if (missingWs > 0) parts.push(`${missingWs} workshop${missingWs === 1 ? '' : 's'}`);
				if (missingImpl > 0) parts.push(`${missingImpl} implementation${missingImpl === 1 ? '' : 's'}`);
				stStatus.textContent = `${parts.join(' & ')} missing stories`;
			} else {
				stStatus.textContent = '100% of completed events have stories';
			}
		}
		if (stFill) {
			stFill.style.width = `${coveragePct}%`;
			stFill.classList.toggle('is-low', totalDoneEvents > 0 && coveragePct < 50);
		}
		if (stHead) stHead.textContent = `${storiesCount.toLocaleString()} ${storiesCount === 1 ? 'Story' : 'Stories'} Submitted`;
		if (stPct) stPct.textContent = `${coveragePct}% Coverage`;
		if (stWsCnt) stWsCnt.textContent = `${wsStories.toLocaleString()} stories`;
		if (stWsSub) stWsSub.textContent = `${wsWithStories} / ${completedWs.length} completed`;
		if (stImplCnt) stImplCnt.textContent = `${implStories.toLocaleString()} stories`;
		if (stImplSub) stImplSub.textContent = `${implWithStories} / ${gradImpl.length} graduated`;

		// Smart Story Tracker CTA target: route to Implementations if Workshops are covered & Implementations need stories
		const wsMissingStories = Math.max(0, completedWs.length - wsWithStories);
		const implMissingStories = Math.max(0, gradImpl.length - implWithStories);
		const smartStoryTab = (wsMissingStories === 0 && implMissingStories > 0) ? 'tab-btn-implementations' : 'tab-btn-workshops';
		['btn-jump-stories', 'btn-jump-stories-arrow'].forEach((bid) => {
			const el = document.getElementById(bid);
			if (el) el.setAttribute('data-target-tab', smartStoryTab);
		});

		// 3. Factual Uncapped Ministry Health Metrics + Segmented Semi-Circle Gauge
		const uniqueImplChurches = new Set(
			implList.filter((i) => i.status !== 'Halted' && i.church).map((i) => `${i.nation}::${i.church.trim().toLowerCase()}`)
		).size;
		const healthActivation = churchesTrained > 0 ? Math.round((uniqueImplChurches / churchesTrained) * 100) : 0;

		const earliestWsByNation = {};
		completedWs.forEach((w) => {
			if (!w.nation || !w.startDate) return;
			const ts = new Date(w.endDate || w.startDate).getTime();
			if (Number.isNaN(ts)) return;
			if (!earliestWsByNation[w.nation] || ts < earliestWsByNation[w.nation]) {
				earliestWsByNation[w.nation] = ts;
			}
		});
		let launchDaysSum = 0;
		let launchCount = 0;
		implList.forEach((i) => {
			if (!i.nation || !i.startDate || !earliestWsByNation[i.nation]) return;
			const startTs = new Date(i.startDate).getTime();
			if (Number.isNaN(startTs)) return;
			const diffDays = Math.round((startTs - earliestWsByNation[i.nation]) / 86400000);
			if (diffDays >= 0 && diffDays <= 730) {
				launchDaysSum += diffDays;
				launchCount += 1;
			}
		});
		const avgVelocity = launchCount > 0 ? Math.round(launchDaysSum / launchCount) : 0;

		const gradTargetBase = gradImpl.reduce((s, i) => s + (Number(i.actualEnrolled) || Number(i.targetChildren) || 0), 0);
		const healthDiscipleship = gradTargetBase > 0 ? Math.round((gradReached / gradTargetBase) * 100) : 0;

		const finishedChoices = gradImpl.filter((i) => i.continuing === 'Yes' || i.continuing === 'No');
		const continuingYes = finishedChoices.filter((i) => i.continuing === 'Yes').length;
		const healthRetention = finishedChoices.length > 0 ? Math.round((continuingYes / finishedChoices.length) * 100) : 0;

		const obstacleCounts = {};
		implList.forEach((i) => {
			if ((i.status === 'Halted' || i.continuing === 'No') && i.haltReason) {
				const cat = categorizeObstacle(i.haltReason);
				if (cat) obstacleCounts[cat] = (obstacleCounts[cat] || 0) + 1;
			}
		});
		const topObstacleEntry = Object.entries(obstacleCounts).sort((a, b) => b[1] - a[1])[0];
		const primaryObstacle = topObstacleEntry ? `${esc(tr(topObstacleEntry[0]))} (${topObstacleEntry[1]})` : esc(tr('No obstacles logged'));

		const leaderMultiplier = leadersTrained > 0 ? (gradReached / leadersTrained).toFixed(2) : '0.00';
		const materialRatio = reachedCount > 0 ? (abImplGiven / reachedCount).toFixed(2) : '0.00';

		// Populate Segmented Semi-Circle Gauge Data
		lastGaugeMetrics = {
			activation: {
				title: 'Church Activation',
				sub: 'Trained churches launching classes',
				pct: healthActivation,
				centerSub: launchCount > 0 ? `Avg. ${avgVelocity}d launch` : `${uniqueImplChurches}/${churchesTrained} churches`,
				note: `${uniqueImplChurches.toLocaleString()} of ${churchesTrained.toLocaleString()} trained churches have launched active implementations.`,
			},
			discipleship: {
				title: `${categoryLabels.participant_term} Discipleship`,
				sub: 'Graduation rate vs. enrolled target',
				pct: healthDiscipleship,
				centerSub: `${gradImpl.length} grad. classes`,
				note: `${gradReached.toLocaleString()} graduated out of ${gradTargetBase.toLocaleString()} enrolled target.`,
			},
			retention: {
				title: 'Church Retention',
				sub: 'Returning for subsequent semesters',
				pct: healthRetention,
				centerSub: `${continuingYes}/${finishedChoices.length} returning`,
				note: `Primary obstacle: ${topObstacleEntry ? topObstacleEntry[0] : 'None logged'}`,
			},
		};
		updateGaugeCard();

		const botL1 = document.getElementById('eemts-gauge-bot-lbl1');
		const botV1 = document.getElementById('eemts-gauge-bot-val1');
		const botL2 = document.getElementById('eemts-gauge-bot-lbl2');
		const botV2 = document.getElementById('eemts-gauge-bot-val2');
		if (botL1) botL1.textContent = categoryLabels.ongoing_label;
		if (botV1) botV1.textContent = ongoingReached.toLocaleString();
		if (botL2) botL2.textContent = categoryLabels.graduated_label;
		if (botV2) botV2.textContent = gradReached.toLocaleString();

		// 4. Clean 4-Card Health Breakdown Strip
		const healthRow = document.getElementById('eemts-health-row');
		if (healthRow) {
			const panels = [
				{
					metric: 'activation',
					big: `${healthActivation}%`,
					title: 'Church Activation',
					math: `${uniqueImplChurches.toLocaleString()} / ${churchesTrained.toLocaleString()} launched`,
					detail: launchCount > 0 ? `Avg. ${avgVelocity} days to launch` : 'Launch velocity awaiting dates',
					icon: 'rocket',
				},
				{
					metric: 'discipleship',
					big: `${healthDiscipleship}%`,
					title: `${categoryLabels.participant_term} Discipleship`,
					math: `${gradReached.toLocaleString()} / ${gradTargetBase.toLocaleString()} graduated`,
					detail: `${gradImpl.length} graduated semesters`,
					icon: 'graduation-cap',
				},
				{
					metric: 'retention',
					big: `${healthRetention}%`,
					title: 'Church Retention',
					math: `${continuingYes} / ${finishedChoices.length} continuing`,
					detail: `Obstacle: ${primaryObstacle}`,
					icon: 'shield-alert',
				},
				{
					metric: 'multiplier',
					big: `${leaderMultiplier}x`,
					title: 'Leader Multiplier',
					math: `${gradReached.toLocaleString()} grads / ${leadersTrained.toLocaleString()} leaders`,
					detail: `Material Ratio: ${materialRatio}:1`,
					icon: 'trending-up',
				},
			];
			healthRow.innerHTML = panels.map((p) => `
				<div class="col-6 col-xl-3">
					<button type="button" class="eemts-health-card is-interactive w-100 text-start" data-health-metric="${p.metric}" title="Inspect ${esc(p.title)} cohort">
						<div class="d-flex justify-content-between align-items-center mb-2">
							<span class="eemts-health-badge">${p.big}</span>
							<i data-lucide="${p.icon}" class="eemts-icon-sm text-muted"></i>
						</div>
						<div class="fw-semibold small text-dark">${esc(p.title)}</div>
						<div class="eemts-card-sub mb-1">${esc(p.math)}</div>
						<div class="small fw-medium eemts-text-blue" style="font-size:0.74rem;">${p.detail}</div>
					</button>
				</div>
			`).join('');
			healthRow.querySelectorAll('[data-health-metric]').forEach((hBtn) => {
				hBtn.addEventListener('click', () => {
					if (window.EEMTS_Drilldown && typeof window.EEMTS_Drilldown.open === 'function') {
						window.EEMTS_Drilldown.open({ kind: 'health', metric: hBtn.getAttribute('data-health-metric') || 'activation' });
					}
				});
			});
		}

		renderCharts(completedWs, implList, categoryLabels, activeProgramId);
		computeAndRenderLeaderboard(completedWs, implList, categoryLabels, scopeLabel);

		if (window.lucide && window.lucide.createIcons) {
			window.lucide.createIcons();
		}
	}

	function syncChartEmptyOverlay(canvasEl, isEmpty, msg = 'No records in selected filter window') {
		if (!canvasEl || !canvasEl.parentElement) return;
		const wrap = canvasEl.parentElement;
		let badge = wrap.querySelector('.eemts-chart-empty-pill');
		if (isEmpty) {
			if (!badge) {
				badge = document.createElement('div');
				badge.className = 'eemts-chart-empty-pill';
				wrap.appendChild(badge);
			}
			badge.textContent = msg;
			badge.style.display = 'inline-flex';
		} else if (badge) {
			badge.style.display = 'none';
		}
	}

	function destroyChart(key) {
		if (charts[key]) {
			charts[key].destroy();
			charts[key] = null;
		}
	}

	function isDarkThemeActive() {
		return document.documentElement.getAttribute('data-eemts-theme') === 'dark';
	}

	function renderCharts(completedWs, implList, categoryLabels, activeProgramId) {
		if (!window.Chart) return;
		const isDark = isDarkThemeActive();
		const tickClr = isDark ? '#94a3b8' : '#7b858b';
		const gridClr = isDark ? 'rgba(148, 163, 184, 0.14)' : '#eef1f4';
		const tipBg = isDark ? '#131c31' : '#ffffff';
		const tipTxt = isDark ? '#f1f5f9' : '#231f20';
		const tipBdr = isDark ? '#263352' : '#e4e8ec';
		window.Chart.defaults.font.family = "'Open Sans'";
		window.Chart.defaults.color = tickClr;
		const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

		const trData = Array(12).fill(0);
		const chTrainedData = Array(12).fill(0);
		const reachedData = Array(12).fill(0);
		const chImplData = Array(12).fill(0);

		completedWs.forEach((w) => {
			const m = parseSafeMonth(w.startDate);
			if (m >= 0) {
				trData[m] += Number(w.participants) || 0;
				chTrainedData[m] += Number(w.churches) || 0;
			}
		});

		implList.forEach((i) => {
			const m = parseSafeMonth(i.distDate || i.startDate);
			if (m >= 0) {
				if (i.status === 'Graduated') reachedData[m] += Number(i.gradChildren) || 0;
				else if (i.status === 'Currently Ongoing') reachedData[m] += Number(i.targetChildren) || 0;
				if (i.status !== 'Halted') chImplData[m] += 1;
			}
		});

		// Highlight the peak activity month in full EEI Blue (#003595), others in soft EE Blue tint (#d6e2f5)
		const combinedMonthly = months.map((_, idx) => trData[idx] + reachedData[idx]);
		const maxMonthVal = Math.max(...combinedMonthly);
		const peakIdx = maxMonthVal > 0 ? combinedMonthly.indexOf(maxMonthVal) : new Date().getMonth();

		const reachedColors = months.map((_, i) => (i === peakIdx ? '#4f87a9' : '#ebf0f9'));
		const trainedColors = months.map((_, i) => (i === peakIdx ? '#003595' : '#c5d6ee'));

		// Chart 1: Hero Rounded Stacked Bar Chart
		const ctxLine = document.getElementById('eemtsTrajectoryChart');
		if (ctxLine) {
			syncChartEmptyOverlay(ctxLine, maxMonthVal === 0, 'No completed workshops or active classes in this period');
			destroyChart('line');
			charts.line = new Chart(ctxLine, {
				type: 'bar',
				data: {
					labels: months,
					datasets: [
						{
							label: window.EEMTS_I18N ? window.EEMTS_I18N.d(categoryLabels.reached_label) : categoryLabels.reached_label,
							data: reachedData,
							backgroundColor: reachedColors,
							borderRadius: 10,
							borderSkipped: false,
							maxBarThickness: 38,
						},
						{
							label: window.EEMTS_I18N ? window.EEMTS_I18N.d(`${categoryLabels.participant_term} Trained`) : `${categoryLabels.participant_term} Trained`,
							data: trData,
							backgroundColor: trainedColors,
							borderRadius: 10,
							borderSkipped: false,
							maxBarThickness: 38,
						},
					],
				},
				options: {
					responsive: true,
					maintainAspectRatio: false,
					interaction: { mode: 'index', intersect: false },
					plugins: {
						legend: { position: 'top', align: 'end', labels: { usePointStyle: true, boxWidth: 8, font: { family: 'Open Sans', size: 11 } } },
						tooltip: {
							backgroundColor: tipBg,
							titleColor: tipTxt,
							bodyColor: tipTxt,
							borderColor: tipBdr,
							borderWidth: 1,
							padding: 12,
							cornerRadius: 12,
							displayColors: true,
						},
					},
					scales: {
						x: { stacked: true, grid: { display: false }, border: { display: false } },
						y: { stacked: true, beginAtZero: true, grid: { color: gridClr }, border: { display: false } },
					},
				},
			});
		}

		// Chart 2: Implementation Lifecycle Status Doughnut
		const ctxStatus = document.getElementById('eemtsStatusChart');
		if (ctxStatus) {
			const counts = { Scheduled: 0, 'Currently Ongoing': 0, Graduated: 0, Halted: 0 };
			implList.forEach((i) => {
				if (Object.prototype.hasOwnProperty.call(counts, i.status)) counts[i.status]++;
			});
			const totalImpl = implList.length;
			const stBadge = document.getElementById('chart-status-total');
			if (stBadge) stBadge.textContent = `${totalImpl} Total`;

			destroyChart('status');
			charts.status = new Chart(ctxStatus, {
				type: 'doughnut',
				plugins: [centerTextPlugin],
				data: {
					labels: Object.keys(counts).map((k) => (window.EEMTS_I18N ? window.EEMTS_I18N.d(k) : k)),
					datasets: [{
						data: totalImpl > 0 ? Object.values(counts) : [1],
						backgroundColor: totalImpl > 0 ? ['#d2cba4', '#4f87a9', '#81a7a1', '#c22026'] : ['#f3f5f7'],
						borderWidth: 2,
						borderColor: isDark ? '#131c31' : '#ffffff',
					}],
				},
				options: {
					responsive: true,
					maintainAspectRatio: false,
					cutout: '68%',
					onClick: (evt, elems) => {
						if (!elems || !elems.length || totalImpl === 0) return;
						const statusKeys = Object.keys(counts);
						const pickedStatus = statusKeys[elems[0].index];
						if (pickedStatus && window.EEMTS_Drilldown) {
							window.EEMTS_Drilldown.open({ kind: 'chart-status', status: pickedStatus });
						}
					},
					plugins: {
						legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, padding: 10, font: { family: 'Open Sans', size: 11 } } },
						tooltip: { enabled: totalImpl > 0 },
						eemtsCenterText: { text: totalImpl.toLocaleString(), sub: 'Classes' },
					},
				},
			});
		}

		// Chart 3: Monthly Church Mobilization Dual Bar
		const ctxChurch = document.getElementById('eemtsChurchChart');
		if (ctxChurch) {
			const hasChurchActivity = chTrainedData.some((v) => v > 0) || chImplData.some((v) => v > 0);
			syncChartEmptyOverlay(ctxChurch, !hasChurchActivity, 'No church mobilization logged in this period');
			destroyChart('church');
			charts.church = new Chart(ctxChurch, {
				type: 'bar',
				data: {
					labels: months,
					datasets: [
						{ label: 'Churches Trained', data: chTrainedData, backgroundColor: '#d6e2f5', borderRadius: 6 },
						{ label: 'Launching Classes', data: chImplData, backgroundColor: '#003595', borderRadius: 6 },
					],
				},
				options: {
					responsive: true,
					maintainAspectRatio: false,
					onClick: (evt, elems) => {
						if (!elems || !elems.length) return;
						const mIdx = elems[0].index;
						if (typeof mIdx === 'number' && window.EEMTS_Drilldown) {
							window.EEMTS_Drilldown.open({ kind: 'chart-month', monthIdx: mIdx, monthLabel: months[mIdx] || '' });
						}
					},
					plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, font: { family: 'Open Sans', size: 11 } } } },
					scales: {
						y: { beginAtZero: true, grid: { color: gridClr }, border: { display: false } },
						x: { grid: { display: false }, border: { display: false } },
					},
				},
			});
		}

		// Chart 4: Top Programs / Nations Impact Horizontal Bar
		const ctxCompare = document.getElementById('eemtsImpactCompareChart');
		if (ctxCompare) {
			const groupByProgram = !activeProgramId;
			const map = {};
			completedWs.forEach((w) => {
				const k = groupByProgram ? (w.programName || 'EE Program') : (w.nation || 'Unknown');
				map[k] = (map[k] || 0) + (Number(w.participants) || 0);
			});
			implList.forEach((i) => {
				const k = groupByProgram ? (i.programName || 'EE Program') : (i.nation || 'Unknown');
				const add = i.status === 'Graduated' ? (Number(i.gradChildren) || 0) : (i.status === 'Currently Ongoing' ? (Number(i.targetChildren) || 0) : 0);
				map[k] = (map[k] || 0) + add;
			});

			const topEntries = Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 6);
			const tTitle = document.getElementById('chart-compare-title');
			const tSub = document.getElementById('chart-compare-sub');
			if (tTitle) tTitle.textContent = groupByProgram ? 'Top EE Programs' : 'Top Nations';
			if (tSub) tSub.textContent = 'Combined trained & reached';
			const cmpBadge = document.getElementById('chart-compare-badge');
			if (cmpBadge) cmpBadge.textContent = `${topEntries.length} Active`;

			syncChartEmptyOverlay(ctxCompare, topEntries.length === 0, 'No impact records in this period');
			destroyChart('compare');
			charts.compare = new Chart(ctxCompare, {
				type: 'bar',
				data: {
					labels: topEntries.length ? topEntries.map((e) => e[0]) : ['No Data'],
					datasets: [{
						label: 'Total Impact',
						data: topEntries.length ? topEntries.map((e) => e[1]) : [0],
						backgroundColor: ['#003595', '#4f87a9', '#81a7a1', '#7b858b', '#d3b337', '#d2cba4'],
						borderRadius: 6,
					}],
				},
				options: {
					indexAxis: 'y',
					responsive: true,
					maintainAspectRatio: false,
					onClick: (evt, elems) => {
						if (!elems || !elems.length || !topEntries.length) return;
						const picked = topEntries[elems[0].index];
						if (picked && window.EEMTS_Drilldown) {
							window.EEMTS_Drilldown.open({
								kind: 'chart-contributor',
								byProgram: groupByProgram,
								label: picked[0],
								value: picked[1],
							});
						}
					},
					plugins: { legend: { display: false } },
					scales: {
						x: { beginAtZero: true, grid: { color: gridClr }, border: { display: false } },
						y: { grid: { display: false }, border: { display: false } },
					},
				},
			});
		}
	}

	function computeAndRenderLeaderboard(completedWs, implList, categoryLabels, scopeLabel) {
		const titleEl = document.getElementById('eemts-leaderboard-title');
		if (titleEl) titleEl.textContent = `${scopeLabel} Top Performers (Top 10)`;

		const ongoingTh = document.getElementById('lb-th-ongoing');
		const gradTh = document.getElementById('lb-th-grad');
		if (ongoingTh) ongoingTh.textContent = categoryLabels.ongoing_label;
		if (gradTh) gradTh.textContent = categoryLabels.graduated_label;

		const stats = {};
		const today = new Date().toISOString().slice(0, 10);

		completedWs.forEach((w) => {
			if (!w.nation) return;
			if (!stats[w.nation]) {
				stats[w.nation] = { nation: w.nation, ws: 0, chImpl: 0, beingTaught: 0, graduated: 0, dueGrad: 0 };
			}
			stats[w.nation].ws += 1;
		});

		implList.forEach((i) => {
			if (!i.nation || !stats[i.nation]) return;
			if (i.status !== 'Halted') stats[i.nation].chImpl += 1;
			if (i.status === 'Currently Ongoing') {
				stats[i.nation].beingTaught += Number(i.targetChildren) || 0;
				if (i.distDate && i.distDate < today) stats[i.nation].dueGrad += 1;
			} else if (i.status === 'Graduated') {
				stats[i.nation].graduated += Number(i.gradChildren) || 0;
			}
		});

		lastRankedRows = Object.values(stats)
			.filter((item) => item.ws > 0)
			.map((item) => {
				const penalty = item.dueGrad * 50;
				const score = (item.chImpl * 100) + (item.beingTaught * 10) + (item.graduated * 5) + (item.ws * 1) - penalty;
				return { ...item, penalty, score };
			})
			.sort((a, b) => b.score - a.score)
			.slice(0, 10);

		renderLeaderboardTableAndPodium(lastRankedRows);
	}

	function renderLeaderboardTableAndPodium(rows) {
		const esc = window.EEMTS_UI.escapeHtml;
		const podiumEl = document.getElementById('eemts-podium-row');
		const tbody = document.getElementById('eemts-leaderboard-tbody');
		if (!tbody) return;

		const sorted = [...rows].sort((a, b) => (b[currentSortKey] ?? 0) - (a[currentSortKey] ?? 0));
		const maxScore = Math.max(1, ...sorted.map((r) => Math.max(0, r.score)));

		if (podiumEl) {
			const top3 = sorted.slice(0, 3);
			podiumEl.innerHTML = top3.map((r, i) => {
				const rank = i + 1;
				const overduePill = r.dueGrad > 0
					? `<span class="eemts-badge-red mt-2">${r.dueGrad} Overdue (&minus;${r.penalty} pts)</span>`
					: `<span class="eemts-badge-green-soft mt-2">On Schedule</span>`;
				return `
					<div class="col-md-4">
						<div class="eemts-podium-card h-100" data-nation="${esc(r.nation)}">
							<div class="d-flex justify-content-between align-items-start mb-3">
								<div class="d-flex align-items-center gap-2">
									<span class="eemts-medal-badge eemts-medal-${rank}">#${rank}</span>
									<div>
										<div>${window.EEMTS_UI.renderNationBadge(r.nation, "is-podium")}</div>
										<div class="eemts-card-sub">Rank ${rank}</div>
									</div>
								</div>
								<div class="text-end">
									<div class="fs-5 fw-bold eemts-text-blue">${r.score.toLocaleString()}</div>
									<div class="eemts-card-sub" style="font-size:0.68rem;">INDEX</div>
								</div>
							</div>
							<div class="row g-1 text-center bg-white rounded-3 p-2 small border">
								<div class="col-3"><div class="fw-bold">${r.chImpl}</div><div class="text-muted" style="font-size:0.66rem;">Churches</div></div>
								<div class="col-3"><div class="fw-bold">${r.beingTaught.toLocaleString()}</div><div class="text-muted" style="font-size:0.66rem;">Ongoing</div></div>
								<div class="col-3"><div class="fw-bold">${r.graduated.toLocaleString()}</div><div class="text-muted" style="font-size:0.66rem;">Grad.</div></div>
								<div class="col-3"><div class="fw-bold">${r.ws}</div><div class="text-muted" style="font-size:0.66rem;">WS</div></div>
							</div>
							<div>${overduePill}</div>
						</div>
					</div>
				`;
			}).join('');

			podiumEl.querySelectorAll('.eemts-podium-card').forEach((card) => {
				card.addEventListener('click', () => {
					if (typeof onNationDrilldownFn === 'function') onNationDrilldownFn(card.getAttribute('data-nation'));
				});
			});
		}

		if (!sorted.length) {
			tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-4">No nations with at least 1 completed workshop in the selected scope &amp; period.</td></tr>';
			return;
		}

		tbody.innerHTML = sorted.map((r, idx) => {
			const rank = idx + 1;
			const pct = Math.max(4, Math.min(100, Math.round((Math.max(0, r.score) / maxScore) * 100)));
			const rankPill = rank <= 3
				? `<span class="eemts-medal-badge eemts-medal-${rank}">#${rank}</span>`
				: `<span class="fw-semibold text-muted ps-2">#${rank}</span>`;
			const overdueFlag = r.dueGrad > 0
				? `<span class="eemts-badge-red eemts-lb-status-pill" title="Penalty: -50 pts × ${r.dueGrad} overdue graduations">${r.dueGrad} Overdue (&minus;${r.penalty})</span>`
				: `<span class="eemts-badge-green-soft eemts-lb-status-pill">Healthy</span>`;

			return `
				<tr class="eemts-lb-row" data-nation="${esc(r.nation)}">
					<td>${rankPill}</td>
					<td><div class="eemts-lb-nation-cell">${window.EEMTS_UI.renderNationBadge(r.nation)}${overdueFlag}</div></td>
					<td class="text-center fw-semibold">${r.chImpl.toLocaleString()}</td>
					<td class="text-center">${r.beingTaught.toLocaleString()}</td>
					<td class="text-center">${r.graduated.toLocaleString()}</td>
					<td class="text-center">${r.ws.toLocaleString()}</td>
					<td class="text-end">
						<div class="fw-bold eemts-text-blue">${r.score.toLocaleString()} pts</div>
						<div class="eemts-score-bar-track"><div class="eemts-score-bar-fill" style="width:${pct}%;"></div></div>
					</td>
				</tr>
			`;
		}).join('');

		tbody.querySelectorAll('.eemts-lb-row').forEach((row) => {
			row.addEventListener('click', () => {
				if (typeof onNationDrilldownFn === 'function') onNationDrilldownFn(row.getAttribute('data-nation'));
			});
		});
	}

	return { wireStaticControls, render, categorizeObstacle };
})();
