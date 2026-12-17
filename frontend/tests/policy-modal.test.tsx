import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { PolicyModal } from '../src/overlays/PolicyModal';

afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

describe('PolicyModal typography & structure (6.11.3)', () => {
	it('renders institutional header without middle dots, numbered articles, and EE ownership callout', () => {
		const onClose = vi.fn();
		const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

		render(<PolicyModal open onClose={onClose} />);

		expect(screen.getByText('Internal Governance & Stewardship Standards')).toBeTruthy();
		expect(screen.getByText(/^Effective\s+/)).toBeTruthy();
		expect(screen.queryByText(/·/)).toBeNull();
		expect(screen.getByText('01')).toBeTruthy();
		expect(screen.getByText('02')).toBeTruthy();

		// EE Exclusive Data Ownership & Anti-AI highlight section
		const ownershipHeading = screen.getByRole('heading', { name: /Exclusive EE Data Ownership/ });
		expect(ownershipHeading.closest('.eemts-policy-section')?.classList.contains('is-highlight')).toBe(true);

		// Switch across Privacy and Safeguarding tabs
		fireEvent.click(screen.getByRole('tab', { name: 'Privacy' }));
		expect(screen.getByRole('heading', { name: /Exclusive EE Ownership & Prohibition of AI Claims/ })).toBeTruthy();

		fireEvent.click(screen.getByRole('tab', { name: 'Child Safeguarding' }));
		expect(screen.getByRole('heading', { name: /Child & Youth Protection/ })).toBeTruthy();

		// Print button & footer Close button work cleanly
		fireEvent.click(screen.getByRole('button', { name: 'Print' }));
		expect(printSpy).toHaveBeenCalledTimes(1);

		const footer = document.querySelector('.eemts-ui-modal-footer') as HTMLElement;
		fireEvent.click(within(footer).getByRole('button', { name: 'Close' }));
		expect(onClose).toHaveBeenCalledTimes(1);
	});
});
