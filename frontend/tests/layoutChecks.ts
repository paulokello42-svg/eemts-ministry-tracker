import { expect } from 'vitest';

/**
 * Every direct child of a 12-column tw- grid needs a column span: Bootstrap's .row made a child
 * without a col-* class full width, but a grid gives it one column. Call while a form is open.
 */
export function expectGridChildrenSpanned(root: ParentNode = document.body): void {
	const loose = Array.from(root.querySelectorAll('.tw-grid-cols-12'))
		.flatMap((grid) => Array.from(grid.children))
		.filter((el) => !Array.from(el.classList).some((c) => /^tw-col-span-\d+$/.test(c)))
		.map((el) => el.outerHTML.slice(0, 120));
	expect(loose, 'grid children without tw-col-span-*').toEqual([]);
}
