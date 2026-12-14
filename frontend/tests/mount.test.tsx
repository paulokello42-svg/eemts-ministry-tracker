import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OWNED_CLASS, ROOT_ATTR, mountScreens, unmountScreens, type MountedScreen } from '../src/mount';

// React 19: tell React this is a test environment so act() flushes renders.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function WorkshopsScreen() {
	return <p>React workshops</p>;
}

function Broken(): never {
	throw new Error('boom');
}

let mounted: MountedScreen[] = [];

beforeEach(() => {
	document.body.innerHTML = `
		<div id="pane-workshops"><div class="legacy">Legacy workshops table</div></div>
		<div id="pane-stories"><div class="legacy">Legacy stories</div></div>
		<div id="pane-calendar"><div class="legacy">Legacy calendar</div></div>`;
});

afterEach(() => {
	act(() => unmountScreens(mounted));
	mounted = [];
});

describe('mountScreens', () => {
	it('mounts an enabled, implemented screen into its pane and marks the pane as React-owned', () => {
		act(() => {
			mounted = mountScreens(['workshops'], { workshops: WorkshopsScreen });
		});
		const pane = document.getElementById('pane-workshops')!;

		expect(mounted.map((m) => m.id)).toEqual(['workshops']);
		expect(pane.classList.contains(OWNED_CLASS)).toBe(true);
		expect(pane.firstElementChild?.getAttribute(ROOT_ATTR)).toBe('workshops');
		expect(pane.textContent).toContain('React workshops');
		expect(pane.querySelector('.legacy')).not.toBeNull(); // kept (hidden by CSS) for fallback
	});

	it('leaves panes alone when the screen is not enabled, not implemented, or unknown', () => {
		act(() => {
			mounted = mountScreens(['stories', 'galaxy', 'calendar'], { workshops: WorkshopsScreen });
		});
		expect(mounted).toEqual([]);
		for (const id of ['workshops', 'stories', 'calendar']) {
			const pane = document.getElementById(`pane-${id}`)!;
			expect(pane.classList.contains(OWNED_CLASS)).toBe(false);
			expect(pane.querySelector(`[${ROOT_ATTR}]`)).toBeNull();
		}
	});

	it('skips a screen whose pane is missing', () => {
		act(() => {
			mounted = mountScreens(['admin'], { admin: WorkshopsScreen });
		});
		expect(mounted).toEqual([]);
	});

	it('shows a recovery card with a Reload button, not an empty tab, if the React screen throws', () => {
		const err = vi.spyOn(console, 'error').mockImplementation(() => {});
		act(() => {
			mounted = mountScreens(['stories'], { stories: Broken });
		});
		const pane = document.getElementById('pane-stories')!;

		expect(pane.classList.contains(OWNED_CLASS)).toBe(true);
		const card = pane.querySelector('[data-eemts-recovery]');
		expect(card?.getAttribute('role')).toBe('alert');
		expect(card?.textContent).toContain('This view could not load');
		expect(card?.querySelector('button')?.textContent).toBe('Reload portal');
		expect(err).toHaveBeenCalled();
	});

	it('unmountScreens restores the legacy pane', () => {
		act(() => {
			mounted = mountScreens(['workshops'], { workshops: WorkshopsScreen });
		});
		act(() => unmountScreens(mounted));
		mounted = [];
		const pane = document.getElementById('pane-workshops')!;

		expect(pane.classList.contains(OWNED_CLASS)).toBe(false);
		expect(pane.querySelector(`[${ROOT_ATTR}]`)).toBeNull();
		expect(pane.textContent).toBe('Legacy workshops table');
	});

	it('defers rendering inactive .eemts-tab-pane screens until the tab becomes active', async () => {
		const renderSpy = vi.fn();
		function LazyStories() {
			renderSpy();
			return <p>React lazy stories</p>;
		}
		document.body.innerHTML = `
			<div id="pane-workshops" class="eemts-tab-pane active"><div class="legacy">Legacy workshops</div></div>
			<div id="pane-stories" class="eemts-tab-pane"><div class="legacy">Legacy stories</div></div>`;

		act(() => {
			mounted = mountScreens(['workshops', 'stories'], { workshops: WorkshopsScreen, stories: LazyStories });
		});

		// Active tab mounts immediately; inactive .eemts-tab-pane defers until first open
		expect(document.getElementById('pane-workshops')!.textContent).toContain('React workshops');
		expect(renderSpy).not.toHaveBeenCalled();
		expect(document.getElementById('pane-stories')!.textContent).not.toContain('React lazy stories');

		// Activating the tab mounts the deferred screen cleanly
		await act(async () => {
			document.getElementById('pane-stories')!.classList.add('active');
			await Promise.resolve();
		});
		expect(renderSpy).toHaveBeenCalled();
		expect(document.getElementById('pane-stories')!.textContent).toContain('React lazy stories');
	});
});
