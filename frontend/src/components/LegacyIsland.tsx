import { useLayoutEffect, useRef } from 'react';

/**
 * Hosts a piece of legacy markup that another legacy module still drives (event listeners, ids,
 * innerHTML updates), inside a React layout.
 *
 * On mount the element matching `selector` is MOVED into this host, leaving a comment marker at
 * its original place; on unmount (including when the screen's error boundary gives the pane back)
 * it is moved back to the marker. Moving keeps the node, its id and its listeners, so the legacy
 * module keeps working unchanged. The host renders no React children, so React never touches it.
 */
export function LegacyIsland({ selector, className }: { selector: string; className?: string }) {
	const hostRef = useRef<HTMLDivElement>(null);

	useLayoutEffect(() => {
		const host = hostRef.current;
		const node = host?.ownerDocument.querySelector(selector);
		if (!host || !node || !node.parentNode || host.contains(node)) return undefined;
		const marker = host.ownerDocument.createComment(`eemts-legacy-island ${selector}`);
		node.parentNode.insertBefore(marker, node);
		host.appendChild(node);
		return () => {
			if (marker.parentNode) {
				marker.parentNode.insertBefore(node, marker);
				marker.remove();
			}
		};
	}, [selector]);

	return <div ref={hostRef} className={className} data-eemts-legacy-island={selector} />;
}
