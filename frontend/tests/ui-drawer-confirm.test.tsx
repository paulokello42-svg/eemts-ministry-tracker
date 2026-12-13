import { act } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfirmHost, Drawer, isScrollLocked, Modal, REACT_DRAWER_ATTR, REACT_MODAL_ATTR } from '../src/ui';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('ui/Drawer & ui/ConfirmHost', () => {
	afterEach(() => {
		cleanup();
		delete window.EEMTS_ReactConfirm;
		document.body.innerHTML = '';
		document.body.className = '';
	});

	it('Drawer renders with logical end/bottom placement, locks scroll, supports back button and closes on Escape', () => {
		const onClose = vi.fn();
		const onBack = vi.fn();
		const { rerender } = render(
			<Drawer open onClose={onClose} title="Record Inspector" eyebrow="WORKSHOP" onBack={onBack} footer={<span>Footer</span>}>
				<button type="button">Inside Action</button>
			</Drawer>,
		);

		const dlg = screen.getByRole('dialog', { name: 'Record Inspector' });
		expect(dlg.hasAttribute(REACT_DRAWER_ATTR)).toBe(true);
		expect(dlg.className).toContain('is-end');
		expect(isScrollLocked()).toBe(true);

		fireEvent.click(screen.getByRole('button', { name: 'Back' }));
		expect(onBack).toHaveBeenCalledTimes(1);

		fireEvent.keyDown(document, { key: 'Escape' });
		expect(onClose).toHaveBeenCalledTimes(1);

		rerender(
			<Drawer open={false} onClose={onClose} title="Record Inspector">
				<span>Hidden</span>
			</Drawer>,
		);
		expect(isScrollLocked()).toBe(false);
	});

	it('ConfirmHost registers window.EEMTS_ReactConfirm, resolves true/false, and shields an underlying Modal from Escape', async () => {
		const parentClose = vi.fn();
		render(
			<>
				<Modal open onClose={parentClose} title="Parent Form">
					<p>Parent content</p>
				</Modal>
				<ConfirmHost />
			</>,
		);

		expect(typeof window.EEMTS_ReactConfirm?.ask).toBe('function');

		let answer: boolean | undefined;
		act(() => {
			void window.EEMTS_ReactConfirm!.ask('Delete Record?', 'This cannot be undone.', 'Delete', true).then((v) => {
				answer = v;
			});
		});

		const alertDlg = screen.getByRole('alertdialog', { name: 'Delete Record?' });
		expect(alertDlg.getAttribute(REACT_MODAL_ATTR)).toBe('top');
		expect(screen.getByRole('button', { name: 'Delete' }).className).toContain('eemts-ui-btn-danger');

		// Escape dismisses ONLY the top ConfirmDialog, NOT the underlying Parent Form modal.
		fireEvent.keyDown(document, { key: 'Escape' });
		await act(async () => {
			await Promise.resolve();
		});
		expect(answer).toBe(false);
		expect(parentClose).not.toHaveBeenCalled();
		expect(isScrollLocked()).toBe(true);

		// Confirm resolves true.
		let confirmed: boolean | undefined;
		act(() => {
			void window.EEMTS_ReactConfirm!.ask('Approve?', 'Proceed now.', 'Approve', false).then((v) => {
				confirmed = v;
			});
		});
		fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
		await act(async () => {
			await Promise.resolve();
		});
		expect(confirmed).toBe(true);
	});
});
