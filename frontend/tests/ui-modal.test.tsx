import { act, useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isScrollLocked, Modal, REACT_MODAL_ATTR } from '../src/ui';
import { BOOTSTRAP_CLASS } from './bootstrapClasses';

afterEach(() => {
	cleanup();
	document.body.innerHTML = '';
});

function allClasses(root: ParentNode): string[] {
	return Array.from(root.querySelectorAll('[class]')).flatMap((el) => Array.from(el.classList));
}

describe('ui/Modal without Bootstrap', () => {
	it('renders a labelled dialog with no Bootstrap classes and the legacy marker', () => {
		render(
			<Modal open onClose={() => {}} title="Grace Church" eyebrow="Workshop">
				<p>Body</p>
			</Modal>,
		);
		const dialog = screen.getByRole('dialog', { name: 'Grace Church' });
		expect(dialog.hasAttribute(REACT_MODAL_ATTR)).toBe(true);
		expect(dialog.getAttribute('aria-modal')).toBe('true');
		expect(document.querySelector('.modal.show')).toBeNull();
		const bootstrap = allClasses(document.body).filter((c) => BOOTSTRAP_CLASS.test(c));
		expect(bootstrap).toEqual([]);
		// The portal's frame class stays, so its form-field rules still apply inside.
		expect(dialog.querySelector('.eemts-modal-content')).not.toBeNull();
		expect(document.querySelector('.eemts-ui-modal-backdrop')).not.toBeNull();
	});

	it('sizes and scrolls large dialogs, and splits the default footer', () => {
		render(
			<Modal open onClose={() => {}} title="Big" size="lg" footer={<span>Left</span>}>
				x
			</Modal>,
		);
		const dlg = document.querySelector('.eemts-ui-modal-dialog')!;
		expect(dlg.classList.contains('is-lg')).toBe(true);
		expect(dlg.classList.contains('is-scrollable')).toBe(true);
		expect(document.querySelector('.eemts-ui-modal-footer')!.classList.contains('is-split')).toBe(true);
	});

	it('closes with Close, Escape and a backdrop press, but not on a press inside', () => {
		const onClose = vi.fn();
		render(
			<Modal open onClose={onClose} title="T">
				<button type="button">Inside</button>
			</Modal>,
		);
		fireEvent.mouseDown(screen.getByRole('button', { name: 'Inside' }));
		expect(onClose).not.toHaveBeenCalled();
		fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]!);
		fireEvent.keyDown(document, { key: 'Escape' });
		fireEvent.mouseDown(screen.getByRole('dialog'));
		expect(onClose).toHaveBeenCalledTimes(3);
	});

	it('leaves Escape to a top-layer React confirm modal stacked above it', () => {
		const onClose = vi.fn();
		render(
			<Modal open onClose={onClose} title="T">
				x
			</Modal>,
		);
		const top = document.createElement('div');
		top.setAttribute('data-eemts-react-modal', 'top');
		document.body.appendChild(top);
		fireEvent.keyDown(document, { key: 'Escape' });
		expect(onClose).not.toHaveBeenCalled();
		top.remove();
	});

	it('locks page scroll while any React modal is open and returns focus on close', () => {
		function Two() {
			const [a, setA] = useState(true);
			const [b, setB] = useState(true);
			return (
				<>
					<button type="button" onClick={() => setA(false)}>
						closeA
					</button>
					<button type="button" onClick={() => setB(false)}>
						closeB
					</button>
					<Modal open={a} onClose={() => setA(false)} title="A">
						a
					</Modal>
					<Modal open={b} onClose={() => setB(false)} title="B">
						b
					</Modal>
				</>
			);
		}
		expect(isScrollLocked()).toBe(false);
		render(<Two />);
		expect(isScrollLocked()).toBe(true);
		act(() => screen.getByRole('button', { name: 'closeA' }).click());
		expect(isScrollLocked()).toBe(true);
		act(() => screen.getByRole('button', { name: 'closeB' }).click());
		expect(isScrollLocked()).toBe(false);
		expect(document.body.style.getPropertyValue('--eemts-ui-scrollbar')).toBe('');
	});

	it('gives focus back to the opener when it closes', () => {
		function Opener() {
			const [open, setOpen] = useState(false);
			return (
				<>
					<button type="button" onClick={() => setOpen(true)}>
						Open
					</button>
					<Modal open={open} onClose={() => setOpen(false)} title="T">
						x
					</Modal>
				</>
			);
		}
		render(<Opener />);
		const opener = screen.getByRole('button', { name: 'Open' });
		opener.focus();
		fireEvent.click(opener);
		expect(document.activeElement).toBe(screen.getByRole('dialog'));
		fireEvent.keyDown(document, { key: 'Escape' });
		expect(document.activeElement).toBe(opener);
	});
});
