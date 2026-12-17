import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { CustomFieldsSection } from '../src/forms/customFields/CustomFieldsSection';
import { fieldsForEntity, slugifyFieldKey, validateCustomFields, type CustomFieldDef } from '../src/forms/customFields/model';
import { buildCsvContent, downloadCsv } from '../src/runtime/store/csvExport';
import { ImplementationsScreen } from '../src/screens/ImplementationsScreen';
import { WorkshopsScreen } from '../src/screens/WorkshopsScreen';
import { __resetLegacyStoreForTests } from '../src/useLegacyState';
import { makeLegacy, makeUi } from './fakeLegacy';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
	cleanup();
	__resetLegacyStoreForTests();
	delete window.EEMTS_Legacy;
	delete window.EEMTS_UI;
	window.localStorage?.clear();
	vi.restoreAllMocks();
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

	it('renders showInTable custom fields in WorkshopsScreen and ImplementationsScreen Columns menu & table cells', () => {
		const cfDefs: CustomFieldDef[] = [
			{
				id: 11,
				fieldKey: 'venue_sponsor',
				entityType: 'workshop',
				label: 'Venue Sponsor',
				helpText: '',
				fieldType: 'text',
				options: [],
				validation: {},
				scopeFilter: {},
				showInTable: true,
				showInExport: true,
				sortOrder: 10,
				isActive: true,
			},
			{
				id: 12,
				fieldKey: 'hidden_ws_note',
				entityType: 'workshop',
				label: 'Hidden Note',
				helpText: '',
				fieldType: 'text',
				options: [],
				validation: {},
				scopeFilter: {},
				showInTable: false,
				showInExport: true,
				sortOrder: 20,
				isActive: true,
			},
			{
				id: 13,
				fieldKey: 'mentor_verified',
				entityType: 'implementation',
				label: 'Mentor Verified',
				helpText: '',
				fieldType: 'checkbox',
				options: [],
				validation: {},
				scopeFilter: {},
				showInTable: true,
				showInExport: true,
				sortOrder: 10,
				isActive: true,
			},
		];

		window.EEMTS_UI = makeUi();
		window.EEMTS_Legacy = makeLegacy({
			hasLoadedData: true,
			customFields: cfDefs,
			context: { isAdmin: true, canEnterRecords: true, editableNations: ['Kenya'] },
			workshops: [
				{
					code: 'KEN-WS-101',
					programId: 1,
					programName: 'EE Classic',
					nation: 'Kenya',
					host: 'Grace Chapel',
					location: 'Nairobi',
					status: 'Completed',
					startDate: '2026-03-01',
					endDate: '2026-03-03',
					churches: 2,
					participants: 15,
					customFields: { venue_sponsor: 'East Africa Partners' },
				},
			],
			implementations: [
				{
					code: 'KEN-IM-201',
					programId: 2,
					programName: 'Hope for Kids',
					nation: 'Kenya',
					church: 'Hope Chapel',
					location: 'Nakuru',
					status: 'Currently Ongoing',
					startDate: '2026-04-01',
					distDate: '2026-07-01',
					targetChildren: 25,
					actualEnrolled: 24,
					gradChildren: 0,
					customFields: { mentor_verified: true },
				},
			],
		}).bridge;

		render(<WorkshopsScreen />);
		expect(screen.getByRole('columnheader', { name: 'Venue Sponsor' })).toBeTruthy();
		expect(screen.queryByRole('columnheader', { name: 'Hidden Note' })).toBeNull();
		expect(screen.getByText('East Africa Partners')).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: 'Columns' }));
		const wsColumnsGroup = screen.getByRole('group', { name: 'Columns' });
		const wsCheck = within(wsColumnsGroup).getByLabelText('Venue Sponsor') as HTMLInputElement;
		expect(wsCheck.checked).toBe(true);
		fireEvent.click(wsCheck);
		expect(screen.queryByRole('columnheader', { name: 'Venue Sponsor' })).toBeNull();

		cleanup();
		render(<ImplementationsScreen />);
		expect(screen.getByRole('columnheader', { name: 'Mentor Verified' })).toBeTruthy();
		expect(screen.getByText('Yes')).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: 'Columns' }));
		const implColumnsGroup = screen.getByRole('group', { name: 'Columns' });
		expect((within(implColumnsGroup).getByLabelText('Mentor Verified') as HTMLInputElement).checked).toBe(true);
	});

	it('includes showInExport custom fields in buildCsvContent and downloadCsv with formula injection protection', async () => {
		const cfDefs: CustomFieldDef[] = [
			{
				id: 1,
				fieldKey: 'partner_formula',
				entityType: 'workshop',
				label: 'Partner Org',
				helpText: '',
				fieldType: 'text',
				options: [],
				validation: {},
				scopeFilter: {},
				showInTable: false,
				showInExport: true,
				sortOrder: 10,
				isActive: true,
			},
			{
				id: 2,
				fieldKey: 'mentor_checked',
				entityType: 'workshop',
				label: 'Mentor Checked',
				helpText: '',
				fieldType: 'checkbox',
				options: [],
				validation: {},
				scopeFilter: {},
				showInTable: false,
				showInExport: true,
				sortOrder: 20,
				isActive: true,
			},
			{
				id: 3,
				fieldKey: 'internal_only',
				entityType: 'workshop',
				label: 'Internal Only',
				helpText: '',
				fieldType: 'text',
				options: [],
				validation: {},
				scopeFilter: {},
				showInTable: true,
				showInExport: false,
				sortOrder: 30,
				isActive: true,
			},
		];

		const rows = [
			{ code: 'KEN-WS-1', customFields: { partner_formula: '=CMD|calc', mentor_checked: true, internal_only: 'skip' } },
			{ code: 'KEN-WS-2', customFields: { partner_formula: '+123', mentor_checked: false } },
			{ code: 'KEN-WS-3', customFields: { partner_formula: '-456' } },
			{ code: 'KEN-WS-4', customFields: { partner_formula: '@evil' } },
			{ code: 'KEN-WS-5', customFields: { partner_formula: '\tlead' } },
			{ code: 'KEN-WS-6', customFields: { partner_formula: '\rcr' } },
		];

		const csv = buildCsvContent(rows, ['code'], { entityType: 'workshop', customFields: cfDefs });
		const lines = csv.split('\n');
		expect(lines[0]).toBe('code,"Partner Org","Mentor Checked"');
		expect(lines[1]).toBe('"KEN-WS-1","\'=CMD|calc","Yes"');
		expect(lines[2]).toBe('"KEN-WS-2","\'+123","No"');
		expect(lines[3]).toBe('"KEN-WS-3","\'-456",""');
		expect(lines[4]).toBe('"KEN-WS-4","\'@evil",""');
		expect(lines[5]).toBe('"KEN-WS-5","\'\tlead",""');
		expect(lines[6]).toBe('"KEN-WS-6","\'\rcr",""');
		expect(csv).not.toContain('Internal Only');

		// Verify downloadCsv resolves customFields from global legacy state by filename entity type
		window.EEMTS_Legacy = makeLegacy({ customFields: cfDefs }).bridge;
		let capturedBlob: Blob | null = null;
		vi.stubGlobal('URL', {
			createObjectURL: vi.fn((blob: Blob) => {
				capturedBlob = blob;
				return 'blob:mock';
			}),
		});
		const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

		downloadCsv('eemts-workshops-2026.csv', [rows[0]!], ['code']);
		expect(clickSpy).toHaveBeenCalledTimes(1);
		expect(capturedBlob).not.toBeNull();
		const capturedCsv = await capturedBlob!.text();
		expect(capturedCsv).toContain('"Partner Org"');
		expect(capturedCsv).toContain('"\'=CMD|calc"');

		vi.unstubAllGlobals();
	});
});
