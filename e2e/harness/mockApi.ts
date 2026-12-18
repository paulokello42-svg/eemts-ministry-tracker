import type { IncomingMessage, ServerResponse } from 'node:http';

export type HarnessPersona = 'admin' | 'comms';

interface WorldNationFixture {
	name: string;
	flag: string;
	iso2: string;
	dial: string;
}

interface GisNationFixture {
	nationId: number;
	nation: string;
	iso2: string;
	continent: string;
	regionName: string;
	activeChurches: number;
	completedWorkshops: number;
	traineesEquipped: number;
	graduatedCount: number;
	geocodedCount: number;
	achievements: string[];
	tier: number;
	label: string;
	badge: string;
	points: number;
	nextTierPoints: number;
	progressPct: number;
}

interface GisZoneFixture {
	zoneId: number;
	name: string;
	code: string;
	geoCode: string;
	activeChurches: number;
	completedWorkshops: number;
	traineesEquipped: number;
	graduatedCount: number;
	latitude: number;
	longitude: number;
	tier: number;
	label: string;
	badge: string;
	points: number;
	nextTierPoints: number;
	progressPct: number;
}

interface BackgroundJobFixture {
	id: string;
	jobType: 'export_csv' | 'rebuild_rollups';
	status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
	createdByEmail: string;
	nationScope: string;
	processedRows: number;
	totalRows: number;
	progressPct: number;
	hasDownload: boolean;
	errorMessage: string;
	createdAt: string;
	updatedAt: string;
	expiresAt: string;
	entity?: string;
	downloadFilename?: string;
	pollCount: number;
}

const WORLD_NATIONS: WorldNationFixture[] = [
	{ name: 'Kenya', flag: '🇰🇪', iso2: 'KE', dial: '+254' },
	{ name: 'Uganda', flag: '🇺🇬', iso2: 'UG', dial: '+256' },
	{ name: 'Nigeria', flag: '🇳🇬', iso2: 'NG', dial: '+234' },
	{ name: 'South Africa', flag: '🇿🇦', iso2: 'ZA', dial: '+27' },
	{ name: 'Brazil', flag: '🇧🇷', iso2: 'BR', dial: '+55' },
	{ name: 'United States', flag: '🇺🇸', iso2: 'US', dial: '+1' },
	{ name: 'India', flag: '🇮🇳', iso2: 'IN', dial: '+91' },
	{ name: 'Philippines', flag: '🇵🇭', iso2: 'PH', dial: '+63' },
	{ name: 'Germany', flag: '🇩🇪', iso2: 'DE', dial: '+49' },
	{ name: 'Afghanistan', flag: '🇦🇫', iso2: 'AF', dial: '+93' },
];

const FULL_CONTINENT_MAP: Record<string, Record<string, string[]>> = {
	Africa: {
		'East Africa': ['Kenya', 'Uganda'],
		'West Africa': ['Nigeria'],
		'Southern Africa': ['South Africa'],
	},
	Americas: {
		'South America': ['Brazil'],
		'North America': ['United States'],
	},
	Asia: {
		'South Asia': ['Afghanistan', 'India'],
		'Southeast Asia': ['Philippines'],
	},
	Europe: {
		'Western Europe': ['Germany'],
	},
};

const COMMS_CONTINENT_MAP: Record<string, Record<string, string[]>> = {
	Africa: {
		'East Africa': ['Kenya'],
	},
};

const PROGRAMS = [
	{
		id: 1,
		name: 'Classic EE',
		category: 'adult',
		code_prefix: 'CEE',
		data_collection_config: { brand_primary: '#003595' },
		story_collection_config: {},
	},
	{
		id: 2,
		name: 'Hope for Kids',
		category: 'children',
		code_prefix: 'HFK',
		data_collection_config: { brand_primary: '#34635c' },
		story_collection_config: {},
	},
	{
		id: 3,
		name: 'XEE Youth',
		category: 'youth',
		code_prefix: 'XEE',
		data_collection_config: { brand_primary: '#4f87a9' },
		story_collection_config: {},
	},
];

const CUSTOM_FIELDS = [
	{
		id: 101,
		fieldKey: 'partner_church',
		entityType: 'workshop',
		label: 'Partner Church',
		helpText: 'Primary local denomination or host network',
		fieldType: 'text',
		options: [],
		validation: {},
		scopeFilter: {},
		showInTable: true,
		showInExport: true,
		sortOrder: 1,
		isActive: true,
	},
	{
		id: 102,
		fieldKey: 'district_lead',
		entityType: 'workshop',
		label: 'District Lead',
		helpText: 'Coordinating local pastor',
		fieldType: 'text',
		options: [],
		validation: {},
		scopeFilter: {},
		showInTable: true,
		showInExport: true,
		sortOrder: 2,
		isActive: true,
	},
];

function futureIso(days: number): string {
	return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

const WORKSHOPS = [
	{
		code: 'WS-KE-2026-001',
		programId: 1,
		programName: 'Classic EE',
		programPrefix: 'CEE',
		programCategory: 'adult',
		nation: 'Kenya',
		zoneId: 1,
		startDate: '2026-02-12',
		endDate: '2026-02-14',
		host: 'Nairobi Gospel Fellowship',
		location: 'Nairobi',
		latitude: -1.292066,
		longitude: 36.821946,
		language: 'English (US)',
		churches: 6,
		participants: 42,
		tbUsed: 24,
		abUsed: 18,
		abImpl: 0,
		traineePaidBooks: 12,
		status: 'Completed',
		approvalStatus: 'Approved',
		storyCount: 1,
		commsArchived: false,
		deletionRequested: false,
		createdByEmail: 'admin@eeworks.org',
		customFields: {
			partner_church: 'East Africa Baptist Network',
			district_lead: 'Rev. Samuel Kariuki',
		},
	},
	{
		code: 'WS-KE-2026-002',
		programId: 2,
		programName: 'Hope for Kids',
		programPrefix: 'HFK',
		programCategory: 'children',
		nation: 'Kenya',
		zoneId: 2,
		startDate: futureIso(10),
		endDate: futureIso(12),
		host: 'Kisumu Grace Chapel',
		location: 'Kisumu',
		latitude: -0.091702,
		longitude: 34.767956,
		language: 'Swahili',
		churches: 4,
		participants: 30,
		tbUsed: 10,
		abUsed: 45,
		abImpl: 20,
		traineePaidBooks: 0,
		status: 'Scheduled',
		approvalStatus: 'Pending',
		storyCount: 0,
		commsArchived: false,
		deletionRequested: false,
		createdByEmail: 'admin@eeworks.org',
		customFields: {
			partner_church: 'Lake Region Sunday School Alliance',
			district_lead: 'Pastor Grace Achieng',
		},
	},
	{
		code: 'WS-UG-2026-001',
		programId: 1,
		programName: 'Classic EE',
		programPrefix: 'CEE',
		programCategory: 'adult',
		nation: 'Uganda',
		zoneId: 0,
		startDate: '2026-03-04',
		endDate: '2026-03-06',
		host: 'Kampala Central Tabernacle',
		location: 'Kampala',
		latitude: 0.347596,
		longitude: 32.58252,
		language: 'English (US)',
		churches: 5,
		participants: 36,
		tbUsed: 18,
		abUsed: 12,
		abImpl: 0,
		traineePaidBooks: 6,
		status: 'Completed',
		approvalStatus: 'Approved',
		storyCount: 1,
		commsArchived: false,
		deletionRequested: false,
		createdByEmail: 'admin@eeworks.org',
		customFields: {
			partner_church: 'Kampala Evangelical Fellowship',
			district_lead: 'Pastor Daniel Mukasa',
		},
	},
	{
		code: 'WS-NG-2026-001',
		programId: 3,
		programName: 'XEE Youth',
		programPrefix: 'XEE',
		programCategory: 'youth',
		nation: 'Nigeria',
		zoneId: 0,
		startDate: '2026-04-08',
		endDate: '2026-04-10',
		host: 'Lagos Living Waters Assembly',
		location: 'Lagos',
		latitude: 6.524379,
		longitude: 3.379206,
		language: 'English (US)',
		churches: 4,
		participants: 28,
		tbUsed: 14,
		abUsed: 14,
		abImpl: 0,
		traineePaidBooks: 4,
		status: 'Completed',
		approvalStatus: 'Approved',
		storyCount: 1,
		commsArchived: false,
		deletionRequested: false,
		createdByEmail: 'admin@eeworks.org',
		customFields: {
			partner_church: 'Lagos Youth Outreach Coalition',
			district_lead: 'Deacon Chinedu Okafor',
		},
	},
	{
		code: 'WS-BR-2026-001',
		programId: 1,
		programName: 'Classic EE',
		programPrefix: 'CEE',
		programCategory: 'adult',
		nation: 'Brazil',
		zoneId: 0,
		startDate: '2026-05-14',
		endDate: '2026-05-16',
		host: 'Igreja Nova Vida São Paulo',
		location: 'São Paulo',
		latitude: -23.55052,
		longitude: -46.633308,
		language: 'Portuguese',
		churches: 3,
		participants: 22,
		tbUsed: 12,
		abUsed: 8,
		abImpl: 0,
		traineePaidBooks: 5,
		status: 'Completed',
		approvalStatus: 'Approved',
		storyCount: 0,
		commsArchived: false,
		deletionRequested: false,
		createdByEmail: 'admin@eeworks.org',
		customFields: {
			partner_church: 'Rede Batista Paulista',
			district_lead: 'Pr. Lucas Almeida',
		},
	},
];

const IMPLEMENTATIONS = [
	{
		code: 'IMP-KE-2026-001',
		programId: 2,
		programName: 'Hope for Kids',
		programPrefix: 'HFK',
		programCategory: 'children',
		nation: 'Kenya',
		semester: '1',
		startDate: '2026-02-20',
		distDate: '2026-05-25',
		church: 'Nairobi Gospel Fellowship',
		location: 'Nairobi',
		coordName: 'Miriam Wanjiku',
		coordPhone: '+254712345678',
		coordEmail: 'miriam@example.org',
		language: 'English (US)',
		targetChildren: 45,
		actualEnrolled: 48,
		gradChildren: 41,
		abIssued: 50,
		abUsed: 48,
		materialsIssuedByNational: 'Yes',
		status: 'Graduated',
		approvalStatus: 'Approved',
		storyCount: 1,
		commsArchived: false,
		deletionRequested: false,
		continuing: 'Yes',
		haltReason: '',
	},
	{
		code: 'IMP-UG-2026-001',
		programId: 1,
		programName: 'Classic EE',
		programPrefix: 'CEE',
		programCategory: 'adult',
		nation: 'Uganda',
		semester: '1',
		startDate: '2026-03-15',
		distDate: futureIso(45),
		church: 'Kampala Central Tabernacle',
		location: 'Kampala',
		coordName: 'Daniel Mukasa',
		coordPhone: '+256771234567',
		coordEmail: 'daniel@example.org',
		language: 'English (US)',
		targetChildren: 24,
		actualEnrolled: 22,
		gradChildren: 0,
		abIssued: 24,
		abUsed: 22,
		materialsIssuedByNational: 'Yes',
		status: 'Currently Ongoing',
		approvalStatus: 'Approved',
		storyCount: 0,
		commsArchived: false,
		deletionRequested: false,
		continuing: 'Yes',
		haltReason: '',
	},
];

const GIS_NATIONS: GisNationFixture[] = [
	{
		nationId: 1,
		nation: 'Kenya',
		iso2: 'KE',
		continent: 'Africa',
		regionName: 'East Africa',
		activeChurches: 14,
		completedWorkshops: 8,
		traineesEquipped: 210,
		graduatedCount: 148,
		geocodedCount: 5,
		achievements: ['Multiplying Nation', 'HFK Pioneer'],
		tier: 4,
		label: 'Multiplying',
		badge: 'Multiplying Hub',
		points: 1250,
		nextTierPoints: 1500,
		progressPct: 83,
	},
	{
		nationId: 2,
		nation: 'Uganda',
		iso2: 'UG',
		continent: 'Africa',
		regionName: 'East Africa',
		activeChurches: 9,
		completedWorkshops: 5,
		traineesEquipped: 118,
		graduatedCount: 74,
		geocodedCount: 2,
		achievements: ['Regional Anchor'],
		tier: 3,
		label: 'Thriving',
		badge: 'Thriving Network',
		points: 640,
		nextTierPoints: 1000,
		progressPct: 64,
	},
	{
		nationId: 3,
		nation: 'Nigeria',
		iso2: 'NG',
		continent: 'Africa',
		regionName: 'West Africa',
		activeChurches: 7,
		completedWorkshops: 4,
		traineesEquipped: 96,
		graduatedCount: 58,
		geocodedCount: 2,
		achievements: ['XEE Momentum'],
		tier: 3,
		label: 'Thriving',
		badge: 'Thriving Network',
		points: 480,
		nextTierPoints: 1000,
		progressPct: 48,
	},
	{
		nationId: 4,
		nation: 'Brazil',
		iso2: 'BR',
		continent: 'Americas',
		regionName: 'South America',
		activeChurches: 5,
		completedWorkshops: 3,
		traineesEquipped: 64,
		graduatedCount: 38,
		geocodedCount: 1,
		achievements: [],
		tier: 2,
		label: 'Growing',
		badge: 'Growing Field',
		points: 320,
		nextTierPoints: 500,
		progressPct: 64,
	},
	{
		nationId: 5,
		nation: 'United States',
		iso2: 'US',
		continent: 'Americas',
		regionName: 'North America',
		activeChurches: 4,
		completedWorkshops: 3,
		traineesEquipped: 52,
		graduatedCount: 30,
		geocodedCount: 1,
		achievements: [],
		tier: 2,
		label: 'Growing',
		badge: 'Growing Field',
		points: 290,
		nextTierPoints: 500,
		progressPct: 58,
	},
	{
		nationId: 6,
		nation: 'India',
		iso2: 'IN',
		continent: 'Asia',
		regionName: 'South Asia',
		activeChurches: 3,
		completedWorkshops: 2,
		traineesEquipped: 44,
		graduatedCount: 22,
		geocodedCount: 1,
		achievements: [],
		tier: 2,
		label: 'Growing',
		badge: 'Growing Field',
		points: 190,
		nextTierPoints: 500,
		progressPct: 38,
	},
	{
		nationId: 7,
		nation: 'Philippines',
		iso2: 'PH',
		continent: 'Asia',
		regionName: 'Southeast Asia',
		activeChurches: 2,
		completedWorkshops: 1,
		traineesEquipped: 28,
		graduatedCount: 14,
		geocodedCount: 1,
		achievements: [],
		tier: 1,
		label: 'Seeded',
		badge: 'Seeded Field',
		points: 110,
		nextTierPoints: 250,
		progressPct: 44,
	},
	{
		nationId: 8,
		nation: 'South Africa',
		iso2: 'ZA',
		continent: 'Africa',
		regionName: 'Southern Africa',
		activeChurches: 2,
		completedWorkshops: 1,
		traineesEquipped: 20,
		graduatedCount: 11,
		geocodedCount: 1,
		achievements: [],
		tier: 1,
		label: 'Seeded',
		badge: 'Seeded Field',
		points: 85,
		nextTierPoints: 250,
		progressPct: 34,
	},
	{
		nationId: 9,
		nation: 'Germany',
		iso2: 'DE',
		continent: 'Europe',
		regionName: 'Western Europe',
		activeChurches: 1,
		completedWorkshops: 1,
		traineesEquipped: 14,
		graduatedCount: 6,
		geocodedCount: 1,
		achievements: [],
		tier: 1,
		label: 'Seeded',
		badge: 'Seeded Field',
		points: 45,
		nextTierPoints: 250,
		progressPct: 18,
	},
	{
		nationId: 10,
		nation: 'Afghanistan',
		iso2: 'AF',
		continent: 'Asia',
		regionName: 'South Asia',
		activeChurches: 0,
		completedWorkshops: 0,
		traineesEquipped: 0,
		graduatedCount: 0,
		geocodedCount: 0,
		achievements: [],
		tier: 0,
		label: 'Unreached',
		badge: 'Unreached',
		points: 0,
		nextTierPoints: 100,
		progressPct: 0,
	},
];

const KENYA_ZONES: GisZoneFixture[] = [
	{
		zoneId: 1,
		name: 'Nairobi',
		code: 'KE-110',
		geoCode: 'KE-110',
		activeChurches: 6,
		completedWorkshops: 4,
		traineesEquipped: 92,
		graduatedCount: 68,
		latitude: -1.292066,
		longitude: 36.821946,
		tier: 4,
		label: 'Multiplying',
		badge: 'Multiplying Zone',
		points: 540,
		nextTierPoints: 600,
		progressPct: 90,
	},
	{
		zoneId: 2,
		name: 'Nyanza',
		code: 'KE-600',
		geoCode: 'KE-600',
		activeChurches: 4,
		completedWorkshops: 2,
		traineesEquipped: 56,
		graduatedCount: 40,
		latitude: -0.091702,
		longitude: 34.767956,
		tier: 3,
		label: 'Thriving',
		badge: 'Thriving Zone',
		points: 340,
		nextTierPoints: 500,
		progressPct: 68,
	},
	{
		zoneId: 3,
		name: 'Rift Valley',
		code: 'KE-700',
		geoCode: 'KE-700',
		activeChurches: 3,
		completedWorkshops: 1,
		traineesEquipped: 38,
		graduatedCount: 25,
		latitude: -0.303099,
		longitude: 36.080026,
		tier: 2,
		label: 'Growing',
		badge: 'Growing Zone',
		points: 220,
		nextTierPoints: 350,
		progressPct: 63,
	},
	{
		zoneId: 4,
		name: 'Coast',
		code: 'KE-300',
		geoCode: 'KE-300',
		activeChurches: 1,
		completedWorkshops: 1,
		traineesEquipped: 24,
		graduatedCount: 15,
		latitude: -4.043477,
		longitude: 39.668206,
		tier: 1,
		label: 'Seeded',
		badge: 'Seeded Zone',
		points: 150,
		nextTierPoints: 250,
		progressPct: 60,
	},
];

const GIS_PINS = [
	{
		ref: 'WS-KE-2026-001',
		kind: 'workshop',
		nation: 'Kenya',
		zoneId: 1,
		label: 'Nairobi Gospel Fellowship',
		status: 'Completed',
		participants: 42,
		city: 'Nairobi',
		date: '2026-02-12',
		latitude: -1.292066,
		longitude: 36.821946,
	},
	{
		ref: 'CH-KE-001',
		kind: 'church',
		nation: 'Kenya',
		zoneId: 2,
		label: 'Kisumu Grace Chapel',
		status: 'Active',
		city: 'Kisumu',
		latitude: -0.091702,
		longitude: 34.767956,
	},
	{
		ref: 'WS-UG-2026-001',
		kind: 'workshop',
		nation: 'Uganda',
		label: 'Kampala Central Tabernacle',
		status: 'Completed',
		participants: 36,
		city: 'Kampala',
		date: '2026-03-04',
		latitude: 0.347596,
		longitude: 32.58252,
	},
	{
		ref: 'WS-NG-2026-001',
		kind: 'workshop',
		nation: 'Nigeria',
		label: 'Lagos Living Waters Assembly',
		status: 'Completed',
		participants: 28,
		city: 'Lagos',
		date: '2026-04-08',
		latitude: 6.524379,
		longitude: 3.379206,
	},
	{
		ref: 'WS-BR-2026-001',
		kind: 'workshop',
		nation: 'Brazil',
		label: 'Igreja Nova Vida São Paulo',
		status: 'Completed',
		participants: 22,
		city: 'São Paulo',
		date: '2026-05-14',
		latitude: -23.55052,
		longitude: -46.633308,
	},
];

const STORIES = [
	{
		id: 1,
		recordType: 'workshop',
		recordCode: 'WS-KE-2026-001',
		storyCategory: 'ojt_encounter',
		storyStatus: 'published',
		storyTitle: 'Kisumu Shopkeeper Embraces Eternal Life During OJT',
		storyDate: '2026-02-14',
		createdAt: '2026-02-14T14:20:00Z',
		submittedBy: 'Miriam Wanjiku',
		nationName: 'Kenya',
		iso2: 'KE',
		programId: 1,
		programName: 'Classic EE',
		hostChurch: 'Nairobi Gospel Fellowship',
		directQuote: 'I had worked my whole life trying to earn peace; today I learned grace is already paid for.',
		captionText:
			'During afternoon OJT in Kisumu, a first-time trainee paired with a seasoned mentor shared the Gospel outline with a neighborhood tailor who prayed to trust Christ.',
		coverUrl: '/story-cover.svg',
		coverMime: 'image/svg+xml',
		posterUrl: '',
		canComment: true,
		openComments: 0,
		consentStatus: 'yes',
		isFeatured: true,
	},
	{
		id: 2,
		recordType: 'implementation',
		recordCode: 'IMP-KE-2026-001',
		storyCategory: 'life_transformation',
		storyStatus: 'published',
		storyTitle: 'Ten-Year-Old Leads Family Evening Prayer After HFK Class',
		storyDate: '2026-05-25',
		createdAt: '2026-05-25T10:15:00Z',
		submittedBy: 'Pastor Grace Achieng',
		nationName: 'Kenya',
		iso2: 'KE',
		programId: 2,
		programName: 'Hope for Kids',
		hostChurch: 'Nairobi Gospel Fellowship',
		directQuote: 'Miriam now leads evening prayer for our whole house with joy.',
		captionText:
			'After Week 4 in the Saturday Hope for Kids club, Miriam trusted Christ and began sharing the Gospel booklet with her grandmother and cousins.',
		coverUrl: '',
		coverMime: '',
		posterUrl: '',
		canComment: true,
		openComments: 0,
		consentStatus: 'yes',
		isFeatured: false,
	},
	{
		id: 3,
		recordType: 'standalone',
		recordCode: 'ST-UG-2026-001',
		storyCategory: 'spiritual_multiplication',
		storyStatus: 'published',
		storyTitle: 'Kampala Youth Mentor Trains Four Campus Witnesses',
		storyDate: '2026-03-18',
		createdAt: '2026-03-18T09:00:00Z',
		submittedBy: 'Daniel Mukasa',
		nationName: 'Uganda',
		iso2: 'UG',
		programId: 3,
		programName: 'XEE Youth',
		hostChurch: 'Kampala Central Tabernacle',
		directQuote: 'Seeing young believers multiply made our whole semester come alive.',
		captionText:
			'Equipped at the March Kampala workshop, four student leaders launched weekly campus outreach pairs and welcomed seven new believers.',
		coverUrl: '',
		coverMime: '',
		posterUrl: '',
		canComment: false,
		openComments: 0,
		consentStatus: 'context',
		isFeatured: false,
	},
];

let jobCounter = 100;
const JOBS: BackgroundJobFixture[] = [
	{
		id: '11111111-1111-4111-8111-111111111101',
		jobType: 'rebuild_rollups',
		status: 'done',
		createdByEmail: 'admin@eeworks.org',
		nationScope: 'Global',
		processedRows: 1240,
		totalRows: 1240,
		progressPct: 100,
		hasDownload: false,
		errorMessage: '',
		createdAt: '2026-05-01T08:00:00Z',
		updatedAt: '2026-05-01T08:01:00Z',
		expiresAt: '2026-06-01T08:00:00Z',
		pollCount: 1,
	},
];

const USER_PREFERENCES: Record<string, unknown> = {
	landingScopeMode: 'remember',
	notifyMilestones: true,
	notifyDigest: true,
	pushMilestones: true,
	pushRestocks: true,
	pushOverdue: true,
	pushWeeklyDigest: true,
};

const ADMIN_USERS = [
	{
		id: 1,
		full_name: 'Paul Okello',
		email: 'admin@eeworks.org',
		role: 'System Administrator',
		jurisdiction_scope: 'Global',
		last_login_at: '2026-05-20 09:30:00',
		totp_enabled: 1,
	},
	{
		id: 2,
		full_name: 'Miriam Wanjiku',
		email: 'miriam.comms@eeworks.org',
		role: 'National Communications Coordinator',
		jurisdiction_scope: 'Kenya',
		last_login_at: '2026-05-19 15:10:00',
		totp_enabled: 0,
	},
];

const ADMIN_ROLES = [
	{ name: 'System Administrator' },
	{ name: 'National Director' },
	{ name: 'National Communications Coordinator' },
	{ name: 'Field Worker' },
];

const AUDIT_LOGS = [
	{
		id: 1,
		logged_at: '2026-05-20 09:35:00',
		user_name: 'Paul Okello',
		action_type: 'ROLLUP_REBUILD',
		details: 'Rebuilt global monthly analytics rollups',
	},
];

const SYSTEM_LOGS = [
	{
		id: 1,
		logged_at: '2026-05-20 09:35:00',
		level: 'INFO',
		category: 'gis',
		message: 'GIS saturation index refreshed',
		duration_ms: 42,
	},
];

const RESTOCKS = [
	{
		req_code: 'RS-KE-2026-001',
		nation_name: 'Kenya',
		program_name: 'Hope for Kids',
		material_type: 'AB',
		language: 'English (US)',
		quantity: 100,
		status: 'Pending ND Approval',
		requester_name: 'Miriam Wanjiku',
		notes: 'Q3 school holiday clubs',
	},
];

function parseCookies(req: IncomingMessage): Record<string, string> {
	const raw = req.headers.cookie || '';
	const out: Record<string, string> = {};
	for (const part of raw.split(';')) {
		const idx = part.indexOf('=');
		if (idx <= 0) continue;
		const k = part.slice(0, idx).trim();
		const v = part.slice(idx + 1).trim();
		if (k) out[k] = decodeURIComponent(v);
	}
	return out;
}

function resolvePersona(req: IncomingMessage): HarnessPersona {
	const hdr = String(req.headers['x-eemts-persona'] || '').toLowerCase();
	if (hdr === 'comms') return 'comms';
	const cookies = parseCookies(req);
	if (cookies.eemts_e2e_persona === 'comms') return 'comms';
	const referer = String(req.headers.referer || '');
	if (referer.includes('persona=comms')) return 'comms';
	return 'admin';
}

function buildContext(persona: HarnessPersona) {
	if (persona === 'comms') {
		return {
			email: 'miriam.comms@eeworks.org',
			name: 'Miriam Wanjiku',
			role: 'National Communications Coordinator',
			isAdmin: false,
			isGlobal: false,
			canManageUsers: false,
			canEnterRecords: false,
			canRequestBooks: false,
			canRequestHfkRestock: false,
			isContinentalCommsOrAdmin: false,
			isNationalComms: true,
			nationalCommsNations: ['Kenya'],
			userNation: 'Kenya',
			nation: 'Kenya',
			editableNations: ['Kenya'],
			ndNations: [],
			continentMap: COMMS_CONTINENT_MAP,
			preferences: USER_PREFERENCES,
			profile: {
				firstName: 'Miriam',
				lastName: 'Wanjiku',
				fullName: 'Miriam Wanjiku',
				nation: 'Kenya',
				role: 'National Communications Coordinator',
				email: 'miriam.comms@eeworks.org',
				phoneCountryCode: '+254',
				phoneNumber: '712345678',
				avatarUrl: '',
			},
		};
	}
	return {
		email: 'admin@eeworks.org',
		name: 'Paul Okello',
		role: 'System Administrator',
		isAdmin: true,
		isGlobal: true,
		canManageUsers: true,
		canEnterRecords: true,
		canRequestBooks: true,
		canRequestHfkRestock: true,
		isContinentalCommsOrAdmin: true,
		isNationalComms: false,
		nationalCommsNations: [],
		userNation: 'Kenya',
		nation: 'Kenya',
		editableNations: WORLD_NATIONS.map((n) => n.name),
		ndNations: ['Kenya'],
		continentMap: FULL_CONTINENT_MAP,
		preferences: USER_PREFERENCES,
		profile: {
			firstName: 'Paul',
			lastName: 'Okello',
			fullName: 'Paul Okello',
			nation: 'Kenya',
			role: 'System Administrator',
			email: 'admin@eeworks.org',
			phoneCountryCode: '+254',
			phoneNumber: '700123456',
			avatarUrl: '',
		},
	};
}

function sendJson(res: ServerResponse, status: number, payload: unknown, extraHeaders: Record<string, string> = {}): void {
	const body = JSON.stringify(payload);
	res.statusCode = status;
	res.setHeader('Content-Type', 'application/json; charset=UTF-8');
	res.setHeader('Cache-Control', 'no-store');
	for (const [k, v] of Object.entries(extraHeaders)) {
		res.setHeader(k, v);
	}
	res.end(body);
}

async function readBody(req: IncomingMessage): Promise<string> {
	const chunks: Buffer[] = [];
	for await (const chunk of req) {
		chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer));
	}
	return Buffer.concat(chunks).toString('utf8');
}

function parseJsonBody(raw: string): Record<string, unknown> {
	if (!raw) return {};
	try {
		const parsed = JSON.parse(raw) as unknown;
		return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
	} catch {
		return {};
	}
}

export async function handleMockApiRequest(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
	const rawUrl = req.url || '/';
	const prefix = '/wp-json/eemts/v1';
	const urlObj = new URL(rawUrl, 'http://localhost:4173');
	if (!urlObj.pathname.startsWith(prefix)) return false;

	const route = urlObj.pathname.slice(prefix.length) || '/';
	const method = (req.method || 'GET').toUpperCase();
	const persona = resolvePersona(req);
	const ctx = buildContext(persona);
	const rawBody = method === 'POST' || method === 'PUT' || method === 'PATCH' ? await readBody(req) : '';
	const body = parseJsonBody(rawBody);

	if (route === '/bootstrap' && method === 'GET') {
		sendJson(res, 200, {
			authenticated: true,
			restNonce: 'e2e-rest-nonce',
			csrfToken: 'e2e-csrf-token',
			cacheScope: persona === 'comms' ? 'scope-comms' : 'scope-admin',
			context: ctx,
			hierarchy: {
				continents: Object.entries(ctx.continentMap).map(([cName, regs], cIdx) => ({
					id: cIdx + 1,
					name: cName,
					regions: Object.entries(regs).map(([rName, nats], rIdx) => ({
						id: (cIdx + 1) * 10 + rIdx + 1,
						name: rName,
						nations: nats.map((nName) => ({
							id: GIS_NATIONS.find((g) => g.nation === nName)?.nationId ?? 99,
							name: nName,
						})),
					})),
				})),
			},
			worldNations: WORLD_NATIONS,
			programs: PROGRAMS,
			allPrograms: PROGRAMS,
			customFields: CUSTOM_FIELDS,
			pinnedRecordCodes: ['WS-KE-2026-001'],
			scaleMode: false,
			bootstrapMode: 'full',
			scopedRowCount: WORKSHOPS.length + IMPLEMENTATIONS.length,
			locales: {
				'en-US': { label: 'English (US)', dir: 'ltr' },
				fr: { label: 'Français', dir: 'ltr' },
				es: { label: 'Español', dir: 'ltr' },
				ar: { label: 'العربية', dir: 'rtl' },
			},
			translations: {},
			dynamicTranslateReady: false,
		});
		return true;
	}

	if (route === '/data' && method === 'GET') {
		const nations = urlObj.searchParams.getAll('nations[]');
		const pid = Number(urlObj.searchParams.get('program_id') || 0);
		const filterFn = (r: { nation: string; programId: number }) => {
			if (nations.length > 0 && !nations.includes(r.nation)) return false;
			if (pid > 0 && Number(r.programId) !== pid) return false;
			return true;
		};
		sendJson(res, 200, {
			workshops: WORKSHOPS.filter(filterFn),
			implementations: IMPLEMENTATIONS.filter(filterFn),
			window: { from: '', olderYears: [] },
		});
		return true;
	}

	if (route === '/inventory' && method === 'GET') {
		sendJson(res, 200, {
			byProgram: [
				{
					programId: 1,
					programName: 'Classic EE',
					primaryMaterialName: 'EE Manuals',
					secondaryMaterialName: 'Gospel Tracts',
					currPrimary: 120,
					currSecondary: 450,
				},
				{
					programId: 2,
					programName: 'Hope for Kids',
					primaryMaterialName: 'Teacher Books',
					secondaryMaterialName: 'Activity Books',
					currPrimary: 65,
					currSecondary: 340,
				},
			],
			totals: { primary: 185, secondary: 790 },
		});
		return true;
	}

	if (route === '/inventory/restock' && method === 'GET') {
		sendJson(res, 200, { requests: RESTOCKS });
		return true;
	}

	if (route === '/strategic-plan' && method === 'GET') {
		const year = Number(urlObj.searchParams.get('year') || 2026);
		sendJson(res, 200, {
			year,
			totalCompleted: 8,
			totalTarget: 15,
			overallPct: 53,
			missingPrograms: [],
			byProgram: [
				{ programId: 1, programName: 'Classic EE', target: 8, completed: 5, pct: 63 },
				{ programId: 2, programName: 'Hope for Kids', target: 7, completed: 3, pct: 43 },
			],
			byNation: [],
		});
		return true;
	}

	if (route === '/deep-hierarchy' && method === 'GET') {
		sendJson(res, 200, {
			zones: KENYA_ZONES.map((z) => ({ id: z.zoneId, name: z.name, nation_name: 'Kenya' })),
			churches: [],
			programLevels: [],
			custody: [],
		});
		return true;
	}

	if (route === '/governance' && method === 'GET') {
		const scopeType = urlObj.searchParams.get('scope_type') || (persona === 'comms' ? 'nation' : 'global');
		const scopeKey = urlObj.searchParams.get('scope_key') || (persona === 'comms' ? 'Kenya' : 'Global');
		const scopedStories =
			scopeType === 'nation'
				? STORIES.filter((s) => s.nationName.toLowerCase() === scopeKey.toLowerCase())
				: STORIES;
		const coverStory = scopedStories[0] ?? STORIES[0]!;
		sendJson(res, 200, {
			scopeType,
			scopeKey,
			displayName: scopeKey === 'Global' ? 'Global' : scopeKey,
			iso2: scopeType === 'nation' ? WORLD_NATIONS.find((n) => n.name === scopeKey)?.iso2 ?? 'KE' : '',
			canEdit: persona === 'admin',
			canManagePrograms: persona === 'admin',
			canManageTeam: persona === 'admin',
			canApproveHfk: persona === 'admin',
			showStock: scopeType === 'nation',
			stories: scopedStories,
			storyCover: { id: Number(coverStory.id), photo: Boolean(coverStory.coverUrl) },
			stats: {
				workshopsTotal: WORKSHOPS.length,
				workshopsCompleted: WORKSHOPS.filter((w) => w.status === 'Completed').length,
				leadersEquipped: 158,
				churchesMobilized: 22,
				implTotal: IMPLEMENTATIONS.length,
				implOngoing: 1,
				implGraduated: 1,
				participantsReached: 70,
				storiesCount: scopedStories.length,
			},
			upcoming: [],
			trainingPrograms: PROGRAMS.map((p) => ({ programId: p.id, programName: p.name, codePrefix: p.code_prefix })),
			targets: [],
			continents: [],
			regions: [],
			nations: [],
		});
		return true;
	}

	if (route === '/v2/gis/saturation' && method === 'GET') {
		const nation = urlObj.searchParams.get('nation') || '';
		const continent = urlObj.searchParams.get('continent') || '';
		let nations = GIS_NATIONS;
		if (nation) {
			nations = GIS_NATIONS.filter((n) => n.nation.toLowerCase() === nation.toLowerCase());
		} else if (continent) {
			nations = GIS_NATIONS.filter((n) => n.continent.toLowerCase() === continent.toLowerCase());
		}
		const isNation = Boolean(nation);
		const matchedNation = nations[0];
		const pins = nation
			? GIS_PINS.filter((p) => p.nation.toLowerCase() === nation.toLowerCase())
			: GIS_PINS;
		const zones = nation.toLowerCase() === 'kenya' ? KENYA_ZONES : [];
		const tiers: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
		for (const n of nations) {
			tiers[n.tier] = (tiers[n.tier] ?? 0) + 1;
		}
		sendJson(res, 200, {
			success: true,
			scope: {
				level: isNation ? 'nation' : continent ? 'continent' : 'global',
				label: isNation ? matchedNation?.nation ?? nation : continent || 'Global Ministry',
				nation: isNation ? matchedNation?.nation ?? nation : undefined,
				iso2: isNation ? matchedNation?.iso2 : undefined,
			},
			nations,
			zones,
			pins,
			tiers,
			xpTotal: nations.reduce((acc, n) => acc + n.points, 0),
			coverage: {
				totalWorkshops: WORKSHOPS.length,
				totalChurches: 14,
				geocodedWorkshops: 4,
				geocodedChurches: 1,
			},
		});
		return true;
	}

	if (route === '/v2/rollups/summary' && method === 'GET') {
		const etag = '"e2e-rollup-v1"';
		if (req.headers['if-none-match'] === etag) {
			res.statusCode = 304;
			res.setHeader('ETag', etag);
			res.end();
			return true;
		}
		sendJson(
			res,
			200,
			{
				success: true,
				dataVersion: 'v1',
				kpis: {
					ws_total: WORKSHOPS.length,
					ws_completed: 4,
					ws_cancelled: 0,
					ws_churches: 22,
					ws_participants: 158,
					ws_tb_used: 78,
					ws_ab_used: 97,
					impl_total: IMPLEMENTATIONS.length,
					impl_ongoing: 1,
					impl_graduated: 1,
					impl_halted: 0,
					impl_enrolled: 70,
					impl_graduated_pax: 41,
					impl_materials_issued: 74,
					impl_materials_used: 70,
					stories_total: STORIES.length,
					standalone_stories: 1,
				},
				monthlyTrend: [
					{ yearMonth: '2026-02', wsCompleted: 1, wsParticipants: 42, wsChurches: 6, implGraduated: 0, implGraduatedPax: 0 },
					{ yearMonth: '2026-03', wsCompleted: 1, wsParticipants: 36, wsChurches: 5, implGraduated: 0, implGraduatedPax: 0 },
					{ yearMonth: '2026-04', wsCompleted: 1, wsParticipants: 28, wsChurches: 4, implGraduated: 0, implGraduatedPax: 0 },
					{ yearMonth: '2026-05', wsCompleted: 1, wsParticipants: 22, wsChurches: 3, implGraduated: 1, implGraduatedPax: 41 },
				],
				byNation: GIS_NATIONS.slice(0, 4).map((n) => ({
					nationId: n.nationId,
					nationName: n.nation,
					wsCompleted: n.completedWorkshops,
					wsChurches: n.activeChurches,
					wsParticipants: n.traineesEquipped,
					implGraduated: 1,
					implGraduatedPax: n.graduatedCount,
					storiesTotal: 1,
				})),
				byProgram: PROGRAMS.map((p) => ({
					programId: p.id,
					programName: p.name,
					wsTotal: 2,
					wsParticipants: 50,
					implTotal: 1,
					implGraduatedPax: 20,
				})),
			},
			{ ETag: etag },
		);
		return true;
	}

	if (route === '/v2/workshops' && method === 'GET') {
		sendJson(res, 200, { items: WORKSHOPS, nextCursor: null, hasMore: false, limit: 50 });
		return true;
	}

	if (route === '/v2/implementations' && method === 'GET') {
		sendJson(res, 200, { items: IMPLEMENTATIONS, nextCursor: null, hasMore: false, limit: 50 });
		return true;
	}

	if (route === '/v2/stories' && method === 'GET') {
		sendJson(res, 200, { items: STORIES, nextCursor: null, hasMore: false, limit: 24 });
		return true;
	}

	if (route === '/v2/jobs/export' && method === 'POST') {
		jobCounter += 1;
		const id = `22222222-2222-4222-8222-${String(jobCounter).padStart(12, '0')}`;
		const entity = String(body.entity || 'workshops');
		const now = new Date().toISOString();
		const job: BackgroundJobFixture = {
			id,
			jobType: 'export_csv',
			status: 'queued',
			createdByEmail: ctx.email,
			nationScope: String(body.nation || 'Global'),
			processedRows: 0,
			totalRows: WORKSHOPS.length,
			progressPct: 10,
			hasDownload: false,
			errorMessage: '',
			createdAt: now,
			updatedAt: now,
			expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
			entity,
			downloadFilename: `eemts-${entity}-export.csv`,
			pollCount: 0,
		};
		JOBS.unshift(job);
		sendJson(res, 200, { success: true, job });
		return true;
	}

	if (route === '/admin/jobs/rebuild-rollups' && method === 'POST') {
		jobCounter += 1;
		const id = `33333333-3333-4333-8333-${String(jobCounter).padStart(12, '0')}`;
		const now = new Date().toISOString();
		const job: BackgroundJobFixture = {
			id,
			jobType: 'rebuild_rollups',
			status: 'done',
			createdByEmail: ctx.email,
			nationScope: 'Global',
			processedRows: 1240,
			totalRows: 1240,
			progressPct: 100,
			hasDownload: false,
			errorMessage: '',
			createdAt: now,
			updatedAt: now,
			expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
			pollCount: 1,
		};
		JOBS.unshift(job);
		sendJson(res, 200, { success: true, job });
		return true;
	}

	if (route === '/v2/jobs' && method === 'GET') {
		sendJson(res, 200, { success: true, jobs: JOBS });
		return true;
	}

	const jobDownloadMatch = route.match(/^\/v2\/jobs\/([^/]+)\/download$/);
	if (jobDownloadMatch && method === 'GET') {
		const uuid = decodeURIComponent(jobDownloadMatch[1] ?? '');
		const job = JOBS.find((j) => j.id === uuid);
		const filename = job?.downloadFilename || `eemts-export-${uuid.slice(0, 8)}.csv`;
		const csv = ['code,programName,nation,host,status', ...WORKSHOPS.map((w) => `${w.code},"${w.programName}","${w.nation}","${w.host}",${w.status}`)].join('\n');
		res.statusCode = 200;
		res.setHeader('Content-Type', 'text/csv; charset=utf-8');
		res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
		res.end(csv);
		return true;
	}

	const jobCancelMatch = route.match(/^\/v2\/jobs\/([^/]+)\/cancel$/);
	if (jobCancelMatch && method === 'POST') {
		const uuid = decodeURIComponent(jobCancelMatch[1] ?? '');
		const job = JOBS.find((j) => j.id === uuid);
		if (job) {
			job.status = 'cancelled';
			job.updatedAt = new Date().toISOString();
		}
		sendJson(res, 200, { success: true, job: job ?? null });
		return true;
	}

	const jobDetailMatch = route.match(/^\/v2\/jobs\/([^/]+)$/);
	if (jobDetailMatch && method === 'GET') {
		const uuid = decodeURIComponent(jobDetailMatch[1] ?? '');
		const job = JOBS.find((j) => j.id === uuid);
		if (!job) {
			sendJson(res, 404, { error: 'Job not found' });
			return true;
		}
		job.pollCount += 1;
		job.status = 'done';
		job.processedRows = job.totalRows || 5;
		job.progressPct = 100;
		job.hasDownload = job.jobType === 'export_csv';
		job.updatedAt = new Date().toISOString();
		sendJson(res, 200, { success: true, job });
		return true;
	}

	if (route === '/quality/scorecard' && method === 'GET') {
		sendJson(res, 200, {
			success: true,
			scorecard: {
				overall: {
					overallScore: 92,
					grade: 'A',
					recordCount: WORKSHOPS.length + IMPLEMENTATIONS.length,
					openAnomalies: 0,
					pillars: {
						storyCompleteness: 88,
						fieldCompleteness: 95,
						reportingTimeliness: 91,
						dataIntegrity: 96,
					},
				},
				byNation: [
					{
						nationId: 1,
						nationName: 'Kenya',
						overallScore: 95,
						grade: 'A',
						recordCount: 3,
						openAnomalies: 0,
						pillars: { storyCompleteness: 90, fieldCompleteness: 98, reportingTimeliness: 94, dataIntegrity: 98 },
					},
				],
			},
			anomalies: [],
			duplicates: [],
		});
		return true;
	}

	if (route === '/notifications' && method === 'GET') {
		sendJson(res, 200, { items: [] });
		return true;
	}

	if (route === '/admin/users' && method === 'GET') {
		sendJson(res, 200, { users: ADMIN_USERS });
		return true;
	}

	if (route === '/admin/roles' && method === 'GET') {
		sendJson(res, 200, { roles: ADMIN_ROLES });
		return true;
	}

	if (route === '/admin/audit-logs' && method === 'GET') {
		sendJson(res, 200, { logs: AUDIT_LOGS });
		return true;
	}

	if (route === '/admin/custom-fields' && method === 'GET') {
		sendJson(res, 200, { fields: CUSTOM_FIELDS });
		return true;
	}

	if (route === '/admin/google-sso' && method === 'GET') {
		sendJson(res, 200, { clientId: '', enabled: false, allowedDomain: 'eeworks.org', origin: 'http://localhost:4173' });
		return true;
	}

	if (route === '/admin/system-logs' && method === 'GET') {
		sendJson(res, 200, { logs: SYSTEM_LOGS, stats: { total: SYSTEM_LOGS.length, errors: 0, avgDurationMs: 42 } });
		return true;
	}

	if (route === '/user/preferences') {
		if (method === 'POST') {
			Object.assign(USER_PREFERENCES, body);
		}
		sendJson(res, 200, { success: true, preferences: USER_PREFERENCES });
		return true;
	}

	if (route === '/profile') {
		sendJson(res, 200, { profile: ctx.profile });
		return true;
	}

	if (route === '/auth/passkey/list') {
		sendJson(res, 200, { totpEnabled: persona === 'admin', passkeys: [] });
		return true;
	}

	if (route === '/auth/heartbeat' && method === 'POST') {
		sendJson(res, 200, { success: true, restNonce: 'e2e-rest-nonce' });
		return true;
	}

	if (route === '/push/vapid-public-key' && method === 'GET') {
		sendJson(res, 200, { success: true, available: true, publicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8', subscriptionCount: 1 });
		return true;
	}

	if (route === '/push/subscribe' && method === 'POST') {
		sendJson(res, 200, { success: true, subscriptionCount: 1 });
		return true;
	}

	if (route === '/push/test' && method === 'POST') {
		sendJson(res, 200, { success: true, sent: 1, failed: 0 });
		return true;
	}

	if (route === '/stories/standalone' && method === 'POST') {
		const code = `ST-KE-2026-${String(STORIES.length + 1).padStart(3, '0')}`;
		sendJson(res, 200, { success: true, code });
		return true;
	}

	if (route === '/workshops' && method === 'POST') {
		sendJson(res, 200, { success: true, code: `WS-KE-2026-${String(WORKSHOPS.length + 1).padStart(3, '0')}` });
		return true;
	}

	if (route === '/implementations' && method === 'POST') {
		sendJson(res, 200, { success: true, code: `IMP-KE-2026-${String(IMPLEMENTATIONS.length + 1).padStart(3, '0')}` });
		return true;
	}

	if (route === '/calendar/pin-toggle' && method === 'POST') {
		sendJson(res, 200, { success: true, pinnedRecordCodes: ['WS-KE-2026-001'] });
		return true;
	}

	if ((route === '/logs/client' || route === '/telemetry/batch' || route === '/translate') && method === 'POST') {
		sendJson(res, 200, { success: true, translations: {} });
		return true;
	}

	sendJson(res, 404, { error: `Unhandled mock E2E route: ${method} ${route}` });
	return true;
}
