import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { bindViewportClamp, clampFloatingElement, useMenu } from '../src/components/useMenu';
import { chartPalette } from '../src/screens/analytics/palette';
import { DateField, SearchField, Segmented, SelectField, SortableTh, sortRows, useSort } from '../src/ui';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
	cleanup();
	sessionStorage.clear();
	delete window.EEMTS_I18N;
	document.documentElement.removeAttribute('style');
});

describe('Segmented (6.10.0, B3)', () => {
	function Harness({ mode }: { mode?: 'pressed' | 'tabs' }) {
		const [v, setV] = useState<'a' | 'b' | 'c'>('a');
		return (
			<Segmented
				label="Pick"
				mode={mode}
				controls="panel"
				value={v}
				onChange={setV}
				options={[
					{ value: 'a', label: 'Alpha' },
					{ value: 'b', label: 'Beta' },
					{ value: 'c', label: 'Gamma' },
				]}
			/>
		);
	}

	it('is a group of toggle buttons with one Tab stop; arrows, Home and End choose and focus', () => {
		render(<Harness />);
		const group = screen.getByRole('group', { name: 'Pick' });
		const [a, b, c] = within(group).getAllByRole('button');
		expect(a!.getAttribute('aria-pressed')).toBe('true');
		expect([a, b, c].map((x) => x!.tabIndex)).toEqual([0, -1, -1]);
		fireEvent.keyDown(a!, { key: 'ArrowRight' });
		expect(b!.getAttribute('aria-pressed')).toBe('true');
		expect(document.activeElement).toBe(b);
		fireEvent.keyDown(b!, { key: 'End' });
		expect(c!.getAttribute('aria-pressed')).toBe('true');
		fireEvent.keyDown(c!, { key: 'ArrowRight' });
		expect(a!.getAttribute('aria-pressed')).toBe('true');
		fireEvent.click(c!);
		expect(c!.className).toContain('is-active');
	});

	it('can be a tablist that controls a panel', () => {
		render(<Harness mode="tabs" />);
		const tabs = within(screen.getByRole('tablist', { name: 'Pick' })).getAllByRole('tab');
		expect(tabs[0]!.getAttribute('aria-selected')).toBe('true');
		expect(tabs[0]!.getAttribute('aria-controls')).toBe('panel');
		fireEvent.keyDown(tabs[0]!, { key: 'ArrowLeft' });
		expect(tabs[2]!.getAttribute('aria-selected')).toBe('true');
	});
});

describe('SearchField (6.10.0, B4)', () => {
	function Harness() {
		const [q, setQ] = useState('');
		return <SearchField label="Search guides" placeholder="Search guides..." value={q} onChange={setQ} size="sm" />;
	}

	it('is a translated search box with a clear button that empties it and keeps focus', () => {
		window.EEMTS_I18N = { d: (s: string) => (s === 'Search guides...' ? 'Rechercher des guides...' : s === 'Clear search' ? 'Effacer' : s) } as unknown as EemtsI18n;
		const { container } = render(<Harness />);
		const box = screen.getByRole('searchbox', { name: 'Search guides' }) as HTMLInputElement;
		expect(box.type).toBe('search');
		expect(box.placeholder).toBe('Rechercher des guides...');
		expect(container.querySelector('.eemts-ui-search-sm')).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Effacer' })).toBeNull();
		fireEvent.change(box, { target: { value: 'consent' } });
		fireEvent.click(screen.getByRole('button', { name: 'Effacer' }));
		expect(box.value).toBe('');
		expect(document.activeElement).toBe(box);
		expect(screen.queryByRole('button', { name: 'Effacer' })).toBeNull();
	});
});

describe('useMenu (6.10.0, M1)', () => {
	function Menu({ onPick }: { onPick: (v: string) => void }) {
		const menu = useMenu();
		return (
			<div>
				<button type="button">Before</button>
				<div ref={menu.anchorRef}>
					<button type="button" {...menu.triggerProps}>
						Add
					</button>
					{menu.open && (
						<ul {...menu.menuProps} aria-label="Add">
							{['Workshop', 'Implementation', 'Story'].map((x) => (
								<li role="none" key={x}>
									<button type="button" {...menu.itemProps()} onClick={menu.select(() => onPick(x))}>
										{x}
									</button>
								</li>
							))}
						</ul>
					)}
				</div>
			</div>
		);
	}

	it('wires the trigger and menu roles, moves focus in, and returns it on Escape or a choice', () => {
		const picked: string[] = [];
		render(<Menu onPick={(v) => picked.push(v)} />);
		const trigger = screen.getByRole('button', { name: 'Add' });
		expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
		expect(trigger.getAttribute('aria-expanded')).toBe('false');

		fireEvent.click(trigger);
		const menu = screen.getByRole('menu', { name: 'Add' });
		expect(trigger.getAttribute('aria-expanded')).toBe('true');
		expect(trigger.getAttribute('aria-controls')).toBe(menu.id);
		const items = within(menu).getAllByRole('menuitem');
		expect(document.activeElement).toBe(items[0]);

		fireEvent.keyDown(menu, { key: 'ArrowDown' });
		expect(document.activeElement).toBe(items[1]);
		fireEvent.keyDown(menu, { key: 'End' });
		expect(document.activeElement).toBe(items[2]);
		fireEvent.keyDown(menu, { key: 'ArrowDown' });
		expect(document.activeElement).toBe(items[0]);
		fireEvent.keyDown(menu, { key: 's' });
		expect(document.activeElement).toBe(items[2]);

		fireEvent.keyDown(document, { key: 'Escape' });
		expect(screen.queryByRole('menu')).toBeNull();
		expect(document.activeElement).toBe(trigger);

		fireEvent.keyDown(trigger, { key: 'ArrowUp' });
		expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Story' }));
		fireEvent.click(screen.getByRole('menuitem', { name: 'Implementation' }));
		expect(picked).toEqual(['Implementation']);
		expect(screen.queryByRole('menu')).toBeNull();
		expect(document.activeElement).toBe(trigger);
	});

	it('closes on an outside mousedown without stealing focus, and on Tab', () => {
		render(<Menu onPick={() => {}} />);
		const trigger = screen.getByRole('button', { name: 'Add' });
		fireEvent.click(trigger);
		fireEvent.mouseDown(screen.getByRole('button', { name: 'Before' }));
		expect(screen.queryByRole('menu')).toBeNull();
		fireEvent.click(trigger);
		fireEvent.keyDown(screen.getByRole('menu'), { key: 'Tab' });
		expect(screen.queryByRole('menu')).toBeNull();
	});

	it('clamps an open menu horizontally back inside narrow mobile viewports', () => {
		const origVw = Object.getOwnPropertyDescriptor(document.documentElement, 'clientWidth');
		const origGetRect = Element.prototype.getBoundingClientRect;
		Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 375 });
		Element.prototype.getBoundingClientRect = function () {
			if (this.getAttribute('role') === 'menu') {
				return { left: -80, right: 120, top: 60, bottom: 200, width: 200, height: 140, x: -80, y: 60, toJSON: () => ({}) } as DOMRect;
			}
			return { left: 12, right: 90, top: 20, bottom: 54, width: 78, height: 34, x: 12, y: 20, toJSON: () => ({}) } as DOMRect;
		};
		try {
			render(<Menu onPick={() => {}} />);
			fireEvent.click(screen.getByRole('button', { name: 'Add' }));
			const menu = screen.getByRole('menu', { name: 'Add' });
			expect(menu.style.maxWidth).toContain('calc(');
			expect(menu.style.translate).toMatch(/^92px\b/);
		} finally {
			Element.prototype.getBoundingClientRect = origGetRect;
			if (origVw) Object.defineProperty(document.documentElement, 'clientWidth', origVw);
			else delete (document.documentElement as { clientWidth?: number }).clientWidth;
		}
	});

	it('bindViewportClamp re-clamps dynamically when child nodes mutate while open (R1.2)', async () => {
		const origVw = Object.getOwnPropertyDescriptor(document.documentElement, 'clientWidth');
		const origVh = Object.getOwnPropertyDescriptor(document.documentElement, 'clientHeight');
		const origGetRect = Element.prototype.getBoundingClientRect;
		Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 375 });
		Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: 500 });

		const wrapper = document.createElement('div');
		const menu = document.createElement('div');
		wrapper.appendChild(menu);
		document.body.appendChild(wrapper);

		let expanded = false;
		Element.prototype.getBoundingClientRect = function () {
			if (this === menu) {
				return expanded
					? ({ left: 20, right: 260, top: 80, bottom: 560, width: 240, height: 480, x: 20, y: 80, toJSON: () => ({}) } as DOMRect)
					: ({ left: 20, right: 260, top: 80, bottom: 200, width: 240, height: 120, x: 20, y: 80, toJSON: () => ({}) } as DOMRect);
			}
			return { left: 20, right: 100, top: 30, bottom: 70, width: 80, height: 40, x: 20, y: 30, toJSON: () => ({}) } as DOMRect;
		};

		const unbind = bindViewportClamp(menu, 12);
		try {
			expect(menu.style.maxHeight).toBe('');

			expanded = true;
			await act(async () => {
				const opt = document.createElement('button');
				opt.textContent = 'Arabic';
				menu.appendChild(opt);
				await Promise.resolve();
			});

			expect(menu.style.maxHeight).not.toBe('');
			expect(menu.style.overflowY).toBe('auto');
		} finally {
			unbind();
			wrapper.remove();
			Element.prototype.getBoundingClientRect = origGetRect;
			if (origVw) Object.defineProperty(document.documentElement, 'clientWidth', origVw);
			else delete (document.documentElement as { clientWidth?: number }).clientWidth;
			if (origVh) Object.defineProperty(document.documentElement, 'clientHeight', origVh);
			else delete (document.documentElement as { clientHeight?: number }).clientHeight;
		}
	});

	it('clampFloatingElement handles position: fixed without setting bottom: 100%, while position: absolute still flips upward (R1.3)', () => {
		const origVw = Object.getOwnPropertyDescriptor(document.documentElement, 'clientWidth');
		const origVh = Object.getOwnPropertyDescriptor(document.documentElement, 'clientHeight');
		const origGetRect = Element.prototype.getBoundingClientRect;
		Object.defineProperty(document.documentElement, 'clientWidth', { configurable: true, value: 390 });
		Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, value: 600 });

		const anchor = document.createElement('div');
		const fixedMenu = document.createElement('div');
		const absMenu = document.createElement('div');
		anchor.appendChild(fixedMenu);
		anchor.appendChild(absMenu);
		document.body.appendChild(anchor);

		Element.prototype.getBoundingClientRect = function () {
			if (this === fixedMenu) {
				return { left: 14, right: 376, top: 450, bottom: 720, width: 362, height: 270, x: 14, y: 450, toJSON: () => ({}) } as DOMRect;
			}
			if (this === absMenu) {
				return { left: 14, right: 254, top: 480, bottom: 740, width: 240, height: 260, x: 14, y: 480, toJSON: () => ({}) } as DOMRect;
			}
			return { left: 300, right: 376, top: 420, bottom: 468, width: 76, height: 48, x: 300, y: 420, toJSON: () => ({}) } as DOMRect;
		};

		const origGetComputedStyle = window.getComputedStyle;
		const styleSpy = vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element) => {
			const base = origGetComputedStyle(el);
			if (el === fixedMenu) {
				return new Proxy(base, {
					get(target, prop) {
						if (prop === 'position') return 'fixed';
						const v = Reflect.get(target, prop);
						return typeof v === 'function' ? v.bind(target) : v;
					},
				});
			}
			return base;
		});

		try {
			clampFloatingElement(fixedMenu, 12);
			expect(fixedMenu.style.bottom).not.toBe('100%');
			expect(fixedMenu.style.maxHeight).not.toBe('');
			expect(fixedMenu.style.overflowY).toBe('auto');

			clampFloatingElement(absMenu, 12);
			expect(absMenu.style.bottom).toBe('100%');
			expect(absMenu.style.top).toBe('auto');
			expect(absMenu.style.overflowY).toBe('auto');
		} finally {
			styleSpy.mockRestore();
			anchor.remove();
			Element.prototype.getBoundingClientRect = origGetRect;
			if (origVw) Object.defineProperty(document.documentElement, 'clientWidth', origVw);
			else delete (document.documentElement as { clientWidth?: number }).clientWidth;
			if (origVh) Object.defineProperty(document.documentElement, 'clientHeight', origVh);
			else delete (document.documentElement as { clientHeight?: number }).clientHeight;
		}
	});
});

describe('sortable headers (6.10.0, T1)', () => {
	it('sorts numbers numerically, text by locale, and puts empty values last both ways', () => {
		const rows = [{ v: 10 }, { v: '' as string | number }, { v: 2 }, { v: 33 }];
		expect(sortRows(rows, (r) => r.v, 'asc').map((r) => r.v)).toEqual([2, 10, 33, '']);
		expect(sortRows(rows, (r) => r.v, 'desc').map((r) => r.v)).toEqual([33, 10, 2, '']);
		const names = [{ n: 'item 10' }, { n: 'Item 2' }, { n: 'élan' }];
		expect(sortRows(names, (r) => r.n, 'asc').map((r) => r.n)).toEqual(['élan', 'Item 2', 'item 10']);
	});

	it('marks the sorted column with aria-sort, flips on a second click and remembers the sort', () => {
		function Table() {
			const [sort, setSort] = useSort<'a' | 'b'>('t', ['a', 'b'], { key: null, dir: 'asc' }, (k) => (k === 'b' ? 'desc' : 'asc'));
			return (
				<table>
					<thead>
						<tr>
							<SortableTh sortKey="a" sort={sort} onSort={setSort}>
								A
							</SortableTh>
							<SortableTh sortKey="b" sort={sort} onSort={setSort}>
								B
							</SortableTh>
						</tr>
					</thead>
				</table>
			);
		}
		const { unmount } = render(<Table />);
		const [a, b] = screen.getAllByRole('columnheader');
		expect(a!.hasAttribute('aria-sort')).toBe(false);
		fireEvent.click(within(b!).getByRole('button'));
		expect(b!.getAttribute('aria-sort')).toBe('descending');
		fireEvent.click(within(b!).getByRole('button'));
		expect(b!.getAttribute('aria-sort')).toBe('ascending');
		unmount();
		render(<Table />);
		expect(screen.getAllByRole('columnheader')[1]!.getAttribute('aria-sort')).toBe('ascending');
		sessionStorage.setItem('eemts_sort_t', '{"key":"zzz","dir":"asc"}');
		cleanup();
		render(<Table />);
		expect(screen.getAllByRole('columnheader').some((th) => th.hasAttribute('aria-sort'))).toBe(false);
	});
});

describe('chart palette (6.10.0, A6)', () => {
	it('has one colour per measure in each theme and prefers the page tokens', () => {
		const light = chartPalette(false);
		const dark = chartPalette(true);
		expect(light.trained).toBe('#003595');
		expect(dark.trained).toBe('#5896ff');
		expect(new Set([light.trained, light.reached, light.churchesTrained, light.launchingClasses]).size).toBe(4);
		document.documentElement.style.setProperty('--ee-blue', '#002770');
		expect(chartPalette(false).trained).toBe('#002770');
	});
});

describe('DateField branded calendar picker', () => {
	function DateHarness() {
		const [val, setVal] = useState('2026-06-15');
		return (
			<>
				<label htmlFor="dt">Event Date</label>
				<DateField id="dt" value={val} min="2026-06-05" max="2026-06-25" onChange={setVal} />
			</>
		);
	}

	it('opens a branded calendar popover, selects a day within range, closes on Escape, and clears cleanly', () => {
		render(<DateHarness />);
		const input = screen.getByLabelText('Event Date') as HTMLInputElement;
		expect(input.value).toBe('2026-06-15');

		fireEvent.click(screen.getByRole('button', { name: 'Choose date' }));
		const dlg = screen.getByRole('dialog', { name: 'Choose date' });
		expect((dlg.querySelector('button[aria-label="2026-06-01"]') as HTMLButtonElement).disabled).toBe(true);
		fireEvent.click(dlg.querySelector('button[aria-label="2026-06-20"]')!);
		expect(input.value).toBe('2026-06-20');
		expect(screen.queryByRole('dialog')).toBeNull();

		fireEvent.click(screen.getByRole('button', { name: 'Choose date' }));
		fireEvent.keyDown(document, { key: 'Escape' });
		expect(screen.queryByRole('dialog')).toBeNull();

		fireEvent.click(screen.getByRole('button', { name: 'Choose date' }));
		fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
		expect(input.value).toBe('');
	});
});

describe('SelectField branded dropdown', () => {
	function SelectHarness() {
		const [status, setStatus] = useState('ALL');
		return (
			<SelectField
				size="sm"
				aria-label="Filter by status"
				value={status}
				onChange={setStatus}
				options={[
					{ value: 'ALL', label: 'All Statuses' },
					{ value: 'Scheduled', label: 'Scheduled' },
					{ value: 'Completed', label: 'Completed' },
				]}
			/>
		);
	}

	it('opens the branded menu, updates the selected value, and returns focus on Escape', () => {
		render(<SelectHarness />);
		const trigger = screen.getByRole('button', { name: 'Filter by status' });
		expect(trigger.textContent).toContain('All Statuses');
		fireEvent.click(trigger);
		const menu = screen.getByRole('menu', { name: 'Filter by status' });
		expect(within(menu).getByRole('menuitemradio', { name: 'All Statuses' }).getAttribute('aria-checked')).toBe('true');
		fireEvent.click(within(menu).getByRole('menuitemradio', { name: 'Completed' }));
		expect(trigger.textContent).toContain('Completed');
		expect(screen.queryByRole('menu')).toBeNull();
		expect(document.activeElement).toBe(trigger);

		fireEvent.click(trigger);
		fireEvent.keyDown(document, { key: 'Escape' });
		expect(screen.queryByRole('menu')).toBeNull();
		expect(document.activeElement).toBe(trigger);
	});
});
