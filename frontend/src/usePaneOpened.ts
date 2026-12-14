import { useEffect, useState } from 'react';

const isActive = (el: HTMLElement | null): boolean => !el || el.classList.contains('active') || el.getAttribute('data-eemts-pane-open') === '1';

/**
 * True once the portal tab `#pane-<id>` has been shown (Bootstrap adds `active`),
 * and it stays true afterwards. Screens use it to fetch their own data on first
 * open instead of at page load, which saves bandwidth on slow connections and
 * keeps requests off the sign-in screen. Without a pane in the page (tests,
 * embeds) it is true straight away.
 */
export function usePaneOpened(id: string): boolean {
	const [opened, setOpened] = useState(() => isActive(document.getElementById(`pane-${id}`)));

	useEffect(() => {
		if (opened) return;
		const el = document.getElementById(`pane-${id}`);
		if (isActive(el)) {
			setOpened(true);
			return;
		}
		const observer = new MutationObserver(() => {
			if (isActive(el)) {
				setOpened(true);
				observer.disconnect();
			}
		});
		observer.observe(el!, { attributes: true, attributeFilter: ['class', 'data-eemts-pane-open'] });
		return () => observer.disconnect();
	}, [id, opened]);

	return opened;
}
