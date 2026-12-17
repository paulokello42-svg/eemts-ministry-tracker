import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CustomFieldsSection } from '../src/forms/customFields/CustomFieldsSection';
import { fieldsForEntity, slugifyFieldKey, validateCustomFields, type CustomFieldDef } from '../src/forms/customFields/model';

afterEach(() => {
	cleanup();
});

const SAMPLE_FIELDS: CustomFieldDef[] = [
	{
		id: 1,
		fieldKey: 'network_partner',
		entityType: 'workshop',
		label: 'Sponsoring Network',
		helpText: 'Name of denominational partner',
		fieldType: 'text',
		options: [],
		validation: { required: true },
		scopeFilter: {},
		showInTable: false,
		showInExport: true,
		sortOrder: 10,
		isActive: true,
	},
	{
		id: 2,
		fieldKey: 'school_level',
		entityType: 'workshop',
		label: 'School Level',
		helpText: '',
		fieldType: 'select',
		options: ['Primary', 'Secondary'],
		validation: {},
		scopeFilter: { programIds: [2], nations: ['Kenya'] },
		showInTable: false,
		showInExport: true,
		sortOrder: 20,
		isActive: true,
	},
	{
		id: 3,
		fieldKey: 'archived_note',
		entityType: 'workshop',
		label: 'Old Field',
		helpText: '',
		fieldType: 'text',
		options: [],
		validation: { required: true },
		scopeFilter: {},
		showInTable: false,
		showInExport: false,
		sortOrder: 30,
		isActive: false,
	},
];

describe('Admin Custom Fields model & renderer (Item #4)', () => {
	it('slugifies field labels into safe snake_case keys', () => {
		expect(slugifyFieldKey('Sponsoring Network')).toBe('sponsoring_network');
		expect(slugifyFieldKey('2026 Cohort Code!')).toBe('cf_2026_cohort_code');
	});

	it('filters active fields by entity, program, and nation scope', () => {
		const kenyaHfk = fieldsForEntity(SAMPLE_FIELDS, 'workshop', { programId: 2, nation: 'Kenya' });
		expect(kenyaHfk.map((f) => f.fieldKey)).toEqual(['network_partner', 'school_level']);

		const ugandaAdult = fieldsForEntity(SAMPLE_FIELDS, 'workshop', { programId: 1, nation: 'Uganda' });
		expect(ugandaAdult.map((f) => f.fieldKey)).toEqual(['network_partner']);
	});

	it('validates required fields and renders CustomFieldsSection inputs cleanly', () => {
		const visible = fieldsForEntity(SAMPLE_FIELDS, 'workshop', { programId: 1, nation: 'Kenya' });
		expect(validateCustomFields(visible, {})).toEqual({
			network_partner: 'Sponsoring Network is required.',
		});
		expect(validateCustomFields(visible, { network_partner: 'Baptist Convention' })).toEqual({});

		const onChange = vi.fn();
		render(
			<CustomFieldsSection
				fields={visible}
				values={{ network_partner: '' }}
				errors={{ network_partner: 'Sponsoring Network is required.' }}
				onChange={onChange}
			/>,
		);

		const input = screen.getByLabelText(/Sponsoring Network/);
		fireEvent.change(input, { target: { value: 'Hope Network' } });
		expect(onChange).toHaveBeenCalledWith('network_partner', 'Hope Network');
		expect(screen.getByText('Sponsoring Network is required.')).toBeTruthy();
	});
});
