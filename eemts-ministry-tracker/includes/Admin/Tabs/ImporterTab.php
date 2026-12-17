<?php
namespace EEMTS\Admin\Tabs;

use EEMTS\Admin\AdminMenu;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Renders the "Universal Global & Hope for Kids Data Importer" tab inside WP Admin -> EEMTS.
 */
class ImporterTab {

	/**
	 * @param array<int, object>               $programs
	 * @param array<int, array<string, mixed>> $flat_nations
	 */
	public static function render( array $programs, array $flat_nations ): void {
		$imp_rest_nonce = wp_create_nonce( 'wp_rest' );
		$imp_rest_url   = rest_url( 'eemts/v1/admin/fetch-gsheet' );
		$prog_lookup_js = [];
		foreach ( $programs as $pr_js ) {
			$prog_lookup_js[] = [
				'id'     => (int) $pr_js->id,
				'name'   => strtolower( trim( (string) $pr_js->name ) ),
				'prefix' => strtolower( trim( (string) $pr_js->code_prefix ) ),
				'label'  => (string) $pr_js->name,
			];
		}
		?>
		<div class="eemts-adm-page-head">
			<div>
				<h2 class="eemts-adm-page-title">Universal Global &amp; Hope for Kids Data Importer</h2>
				<p class="eemts-adm-page-desc">Import any EEMTS dataset from Google Sheets or CSV—including wide Hope for Kids <code>Inventory_Master</code> matrices, Workshops, Implementations, Strategic Plans, Restocks, Stories/Drive Media, Users, Board/Staff, and 4-Tier Geography.</p>
			</div>
			<div style="display:flex;gap:8px;flex-wrap:wrap;">
				<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" id="imp-dl-template-btn">
					<?php AdminMenu::the_icon( 'download', 'eemts-adm-icon-xs' ); ?>
					<span>Download Sample CSV</span>
				</button>
			</div>
		</div>

		<!-- 3-STEP GUIDED WIZARD STEPPER -->
		<div class="eemts-adm-wizard-bar" id="imp-wizard-stepper" style="margin-bottom:18px;">
			<button type="button" class="eemts-adm-wiz-step is-active" data-wiz-goto="1"><span>1</span> Dataset &amp; Source</button>
			<button type="button" class="eemts-adm-wiz-step" data-wiz-goto="2"><span>2</span> Smart Column Map</button>
			<button type="button" class="eemts-adm-wiz-step" data-wiz-goto="3"><span>3</span> Validate, Preview &amp; Import</button>
		</div>

		<div class="eemts-adm-card">
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" enctype="multipart/form-data" id="eemts-data-importer-form">
				<input type="hidden" name="action" value="eemts_run_data_import">
				<?php wp_nonce_field( 'eemts_run_data_import_nonce' ); ?>

				<!-- STEP 1: TARGET DATASET & DATA SOURCE -->
				<div class="imp-wiz-pane" data-wiz-pane="1">
					<div class="eemts-adm-grid-3" style="margin-bottom:16px;">
						<div>
							<label for="imp-target-dataset" class="eemts-adm-label">Target EEMTS Dataset *</label>
							<select name="target_dataset" id="imp-target-dataset" class="eemts-adm-select">
								<optgroup label="Ministry Operations &amp; Stock">
									<option value="workshops">1. Workshops (Training Events)</option>
									<option value="implementations">2. Implementations (Church Classes)</option>
									<option value="inventory">3. Program Material Stock (Normalized or HFK Matrix)</option>
									<option value="restocks">4. Restock &amp; Book Requests</option>
									<option value="strategic_plans">5. Annual Strategic Plans &amp; Targets</option>
									<option value="stories">6. Field Stories &amp; Google Drive Media</option>
								</optgroup>
								<optgroup label="Leadership, Governance &amp; Geography">
									<option value="users">7. Portal Users &amp; Leadership Roster</option>
									<option value="team">8. National Board &amp; Staff Directory</option>
									<option value="profiles_geography">9. National Profiles &amp; 4-Tier Geography</option>
								</optgroup>
							</select>
						</div>
						<div>
							<label for="imp-default-program" class="eemts-adm-label">Default EE Training Program</label>
							<select name="default_program_id" id="imp-default-program" class="eemts-adm-select">
								<?php foreach ( $programs as $pr ) : ?>
									<option value="<?php echo esc_attr( (string) $pr->id ); ?>" <?php selected( 'HFK', (string) $pr->code_prefix ); ?>><?php echo esc_html( (string) $pr->name . ' (' . strtoupper( (string) $pr->category ) . ')' ); ?></option>
								<?php endforeach; ?>
							</select>
						</div>
						<div>
							<label for="imp-default-nation" class="eemts-adm-label">Fallback Nation (If Row Has No Nation)</label>
							<select name="default_nation" id="imp-default-nation" class="eemts-adm-select">
								<option value="">Auto-Detect From Row</option>
								<?php foreach ( $flat_nations as $fn ) : ?>
									<option value="<?php echo esc_attr( $fn['name'] ); ?>"><?php echo esc_html( $fn['flag'] . ' ' . $fn['name'] ); ?></option>
								<?php endforeach; ?>
							</select>
						</div>
					</div>

					<!-- Inventory-Specific Import Mode (Visible when Dataset = Program Material Stock) -->
					<div id="imp-inventory-options-box" style="display:none;background:#f0f6fc;border:1px solid #cfe0f5;border-radius:12px;padding:12px 14px;margin-bottom:16px;">
						<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px;">
							<div style="flex:1;min-width:260px;">
								<strong style="font-size:13px;color:#003595;">Initial Stock Only (`INIT`) &amp; Zero-Stock Exclusion Active</strong>
								<div class="eemts-adm-help" style="margin:2px 0 0;"><code>INIT &lt;Language&gt; TB/AB</code> imports initial stock; <code>CURR &lt;Language&gt; TB/AB</code> is recognized as calculated current stock and ignored. Nations or languages with <code>0</code> stock are excluded completely so nations add stock at setup or via manual allocation.</div>
							</div>
							<div style="min-width:240px;">
								<label for="eemts-adm-f-inventory_import_mode" class="eemts-adm-label" style="margin-bottom:4px;">Stock Quantity Update Mode</label>
								<select id="eemts-adm-f-inventory_import_mode" name="inventory_import_mode" class="eemts-adm-select">
									<option value="replace">Set / Replace Initial Opening Stock</option>
									<option value="add">Add Quantity to Existing Initial Stock</option>
								</select>
							</div>
						</div>
						<label style="display:inline-flex;align-items:center;gap:8px;font-size:12.5px;font-weight:600;color:#231f20;cursor:pointer;">
							<input type="checkbox" name="purge_zero_stock_languages" value="1" checked>
							<span>Remove all existing 0-stock rows, zero-stock nations, and legacy CURR-prefixed rows</span>
						</label>
					</div>

					<div class="eemts-adm-grid-2" style="margin-bottom:16px;">
						<div>
							<label for="imp-gsheet-url" class="eemts-adm-label">Server-Side Google Sheets Fetch (URL or Sheet ID)</label>
							<div class="eemts-adm-input-row">
								<input type="text" name="gsheet_url" id="imp-gsheet-url" class="eemts-adm-input" style="flex:1;" placeholder="https://docs.google.com/spreadsheets/d/...">
								<input type="text" name="gsheet_tab" id="imp-gsheet-tab" class="eemts-adm-input" style="width:150px;" placeholder="Tab (e.g. Inventory_Master)">
								<button type="button" class="eemts-adm-btn eemts-adm-btn-soft" id="imp-fetch-gsheet-btn">Fetch Sheet</button>
							</div>
							<div class="eemts-adm-help">Fetches via WordPress server using your Google Service Account or shared link (zero browser CORS errors).</div>
						</div>
						<div>
							<label for="imp-csv-file" class="eemts-adm-label">Or Upload CSV / TSV File</label>
							<input type="file" name="csv_file" id="imp-csv-file" accept=".csv,.tsv,.txt" class="eemts-adm-input">
							<div class="eemts-adm-help">Supports UTF-8 CSV or tab-separated rows copied directly from Google Sheets / Excel.</div>
						</div>
					</div>

					<div class="eemts-adm-field">
						<label for="imp-raw-csv" class="eemts-adm-label">Spreadsheet / CSV Rows (Header Row + Data Rows) *</label>
						<textarea name="raw_csv_data" id="imp-raw-csv" rows="6" class="eemts-adm-textarea" style="font-family:monospace;font-size:12px;" placeholder="Paste CSV or tab-separated rows from Google Sheets (or select Download Sample CSV above)..."></textarea>
					</div>

					<div style="display:flex;justify-content:flex-end;">
						<button type="button" class="eemts-adm-btn eemts-adm-btn-primary" data-wiz-next="2">
							<span>Next: Map Columns</span>
							<?php AdminMenu::the_icon( 'chevron-right', 'eemts-adm-icon-xs' ); ?>
						</button>
					</div>
				</div>

				<!-- STEP 2: INTERACTIVE COLUMN AUTO-MAPPER -->
				<div class="imp-wiz-pane" data-wiz-pane="2" style="display:none;">
					<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
						<div>
							<strong style="font-size:14px;">Step 2: Match Google Sheet Columns &rarr; EEMTS Database Columns</strong>
							<div class="eemts-adm-help" style="margin:0;">Each card shows your <strong>Google Sheet Column Title</strong> + <strong>Sample Row Value</strong> on top, and the target <strong>EEMTS Database Column Title</strong> in the selector below.</div>
						</div>
						<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" id="imp-auto-map-btn">Re-Run Auto-Map</button>
					</div>

					<!-- Live EEMTS Target Database Schema Legend -->
					<div id="imp-db-schema-guide" style="background:#f8fafc;border:1px solid var(--ee-border);border-radius:12px;padding:12px 14px;margin-bottom:14px;"></div>

					<div id="imp-column-mapper-grid" class="eemts-adm-grid-3" style="margin-bottom:16px;"></div>

					<div class="eemts-adm-field" id="imp-drive-mode-wrap">
						<label for="imp-drive-mode" class="eemts-adm-label">Google Drive Story &amp; Media Import Mode</label>
						<select name="drive_story_mode" id="imp-drive-mode" class="eemts-adm-select" style="max-width:460px;">
							<option value="link_and_record">Create Story Record + Direct Drive Thumbnail &amp; Folder Link</option>
							<option value="skip">Do Not Import Drive Links</option>
						</select>
					</div>

					<div style="display:flex;justify-content:space-between;gap:10px;">
						<button type="button" class="eemts-adm-btn eemts-adm-btn-outline" data-wiz-prev="1">
							<?php AdminMenu::the_icon( 'chevron-left', 'eemts-adm-icon-xs' ); ?>
							<span>Back</span>
						</button>
						<button type="button" class="eemts-adm-btn eemts-adm-btn-primary" id="imp-preview-btn" data-wiz-next="3">
							<span>Next: Validate &amp; Preview Rows</span>
							<?php AdminMenu::the_icon( 'chevron-right', 'eemts-adm-icon-xs' ); ?>
						</button>
					</div>
				</div>

				<!-- STEP 3 & 4: ROW-LEVEL VALIDATION PREVIEW & CONFIRMATION -->
				<div class="imp-wiz-pane" data-wiz-pane="3" style="display:none;">
					<div id="imp-live-preview-box" style="margin-bottom:16px;"></div>

					<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
						<button type="button" class="eemts-adm-btn eemts-adm-btn-outline" data-wiz-prev="2">
							<?php AdminMenu::the_icon( 'chevron-left', 'eemts-adm-icon-xs' ); ?>
							<span>Back to Column Mapping</span>
						</button>
						<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary" id="imp-confirm-btn">
							<?php AdminMenu::the_icon( 'database-zap', 'eemts-adm-icon-xs' ); ?>
							<span>Confirm &amp; Execute Transactional Import</span>
						</button>
					</div>
				</div>
			</form>
		</div>

		<script>
		window.EEMTS_IMPORTER_CFG = {
			fetchUrl: <?php echo wp_json_encode( $imp_rest_url ); ?>,
			restNonce: <?php echo wp_json_encode( $imp_rest_nonce ); ?>,
			nations: <?php echo wp_json_encode( array_map( static fn( $n ) => strtolower( (string) $n['name'] ), $flat_nations ) ); ?>,
			programs: <?php echo wp_json_encode( $prog_lookup_js ); ?>
		};
		jQuery(function(){
			var impCsvArea = document.getElementById('imp-raw-csv');
			var impFileInp = document.getElementById('imp-csv-file');
			var impMapperGrid = document.getElementById('imp-column-mapper-grid');
			var impPreviewBox = document.getElementById('imp-live-preview-box');

			function syncDatasetSpecificUi() {
				var ds = document.getElementById('imp-target-dataset')?.value || 'workshops';
				var invBox = document.getElementById('imp-inventory-options-box');
				var drvBox = document.getElementById('imp-drive-mode-wrap');
				if (invBox) invBox.style.display = (ds === 'inventory') ? 'block' : 'none';
				if (drvBox) drvBox.style.display = (['workshops', 'implementations', 'stories'].indexOf(ds) !== -1) ? 'block' : 'none';
			}
			syncDatasetSpecificUi();

			function setImporterStep(stepNum) {
				var s = String(stepNum);
				document.querySelectorAll('.imp-wiz-pane').forEach(function (pane) {
					pane.style.display = (pane.getAttribute('data-wiz-pane') === s) ? 'block' : 'none';
				});
				document.querySelectorAll('.eemts-adm-wiz-step').forEach(function (btn) {
					btn.classList.toggle('is-active', btn.getAttribute('data-wiz-goto') === s);
				});
				if (s === '2') rebuildColumnMapper();
				if (s === '3') { rebuildColumnMapper(); renderDryRunPreview(); }
			}

			document.querySelectorAll('[data-wiz-goto], [data-wiz-next], [data-wiz-prev]').forEach(function (btn) {
				btn.addEventListener('click', function () {
					var target = btn.getAttribute('data-wiz-goto') || btn.getAttribute('data-wiz-next') || btn.getAttribute('data-wiz-prev');
					if (target) setImporterStep(target);
				});
			});

			var SAMPLE_TEMPLATES = {
				workshops: 'Event Code,Program,Nation (Auto),Start Date,End Date,Host Church,Location,Material Language,# Churches,# Participants,TB Used,AB Used,AB Implementation,Books Paid by Trainee,Status,Notes,Stories?\nHFK-UGA-001,Hope for Kids,Uganda,2026-03-10,2026-03-12,St. Paul Parish,Kampala,English (US),8,34,34,34,840,0,Completed,Thirty-four teachers equipped,https://drive.google.com/drive/folders/EXAMPLE_FOLDER_ID',
				implementations: 'Implementation Code,Program,Nation,Current Semester,Start Date,Graduation Date,Host Church / Org,Location,Coordinator Name,Coordinator Phone,Coordinator Email,Material Language,Target,Enrolled,Graduated,ABs Issued,ABs Used,Issued by National,Semester Status,Continuing,Halt / No-Continue Reason,Drive Folder Link\nIMP-HFK-UGA-001,Hope for Kids,Uganda,1,2026-04-01,2026-06-28,Grace Community Church,Entebbe,Sarah Namukasa,+256700111222,sarah@example.org,English (US),60,58,52,58,52,Yes,Graduated,Yes,,https://drive.google.com/drive/folders/EXAMPLE_FOLDER_ID',
				inventory: 'Nation,INIT English TB,INIT English AB,INIT French TB,INIT French AB,INIT Swahili TB,INIT Swahili AB,TOTAL INIT TB,TOTAL INIT AB\nUganda,250,1500,0,0,100,600,350,2100\nKenya,300,1800,0,0,150,900,450,2700\nRwanda,80,400,120,700,0,0,200,1100',
				restocks: 'Request Code,Nation,Program,Requester Name,Requester Email,Material Type,Language,Quantity,Status,Tracking Info,Notes\nRSK-HFK-UGA-001,Uganda,Hope for Kids,John Mukasa,jmukasa@example.org,AB,English (US),1000,Completed,DHL Waybill #88412,Approved continental HFK shipment',
				strategic_plans: 'Nation,Year,Hope for Kids,Discover Club,Classic EE,XEE,Everyday Evangelism\nUganda,2026,18,6,12,8,10\nKenya,2026,20,8,15,10,12',
				stories: 'Record Code,Record Type,Program,Nation,Story Title,Story Type,Subject Role,Direct Quote,Story Caption,Multiplication Depth,Consent Status,Drive Link\nHFK-UGA-001,workshop,Hope for Kids,Uganda,Kampala Teachers Launch Clubs,changed_life,trained_leader,Seeing children boldly share their faith transformed our church.,Teachers immediately launched Saturday clubs across four parishes.,2,yes,https://drive.google.com/file/d/EXAMPLE_ID/view',
				users: 'Full Name,Email,Role,Nation,Phone Code,Phone Number,Jurisdiction Scope,Is Comms\nGrace Ochieng,grace.ochieng@example.org,National Director,Kenya,+254,712345678,Kenya,0\nDavid Mensah,david.mensah@example.org,Implementation Fieldworker (IFW),Ghana,+233,244123456,Ghana,0',
				team: 'Nation,Group Type,Full Name,Role Title,Phone Number,Year Joined,Expertise Area,Member Status,Affiliation,City\nUganda,board,Rev. Samuel Byaruhanga,Board Chairperson,+256772000111,2019,Pastoral Leadership,Current, Kampala Baptist Church,Kampala\nUganda,staff,Esther Nansubuga,National HFK Coordinator,+256701222333,2021,Children Ministry,Current,EE Uganda Office,Kampala',
				profiles_geography: 'Continent,Region,Nation,ISO Code,ND Name,ND Email,Coord Name,Coord Email,EE Started Year,Multiplying Status,Multiplying Year,Gov Reg Status,Gov Reg Year,Gov Reg Number,Office City\nAfrica,East Africa,Uganda,UGA,Paul Okello,pokello@eeworks.org,Esther Nansubuga,esther@example.org,1988,Multiplying Nation,2014,Registered NGO / FBO,1992,NGO-1142,Kampala'
			};

			document.getElementById('imp-dl-template-btn')?.addEventListener('click', function () {
				var ds = document.getElementById('imp-target-dataset')?.value || 'workshops';
				var csvContent = SAMPLE_TEMPLATES[ds] || SAMPLE_TEMPLATES.workshops;
				var blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
				var link = document.createElement('a');
				link.href = URL.createObjectURL(blob);
				link.download = 'eemts-sample-' + ds + '.csv';
				link.click();
			});

			var DATASET_TARGET_TABLES = {
				workshops: 'wp_eemts_workshops (+ wp_eemts_stories)',
				implementations: 'wp_eemts_implementations (+ wp_eemts_stories)',
				inventory: 'wp_eemts_inventory',
				restocks: 'wp_eemts_restock_requests',
				strategic_plans: 'wp_eemts_strategic_plans',
				stories: 'wp_eemts_stories (+ wp_eemts_story_media)',
				users: 'wp_eemts_users (+ wp_eemts_nations)',
				team: 'wp_eemts_scope_team',
				profiles_geography: 'wp_eemts_nations + wp_eemts_regions + wp_eemts_scope_profiles'
			};

			var TARGET_FIELDS_BY_DATASET = {
				workshops: [
					{ key: '', dbCol: '', label: '-- Ignore Column (Do Not Import) --' },
					{ key: 'code', dbCol: 'code', req: true, label: 'Event / Workshop Code [code]' },
					{ key: 'program', dbCol: 'program_id', label: 'Training Program [program_id]' },
					{ key: 'nation', dbCol: 'nation_id', req: true, label: 'Nation / Country [nation_id]' },
					{ key: 'start_date', dbCol: 'start_date', req: true, label: 'Start Date [start_date]' },
					{ key: 'end_date', dbCol: 'end_date', label: 'End Date [end_date]' },
					{ key: 'host', dbCol: 'host', req: true, label: 'Host Church / Leader [host]' },
					{ key: 'location', dbCol: 'location', label: 'Location / Venue / City [location]' },
					{ key: 'churches', dbCol: 'churches', label: 'Churches Trained [churches]' },
					{ key: 'participants', dbCol: 'participants_count', label: 'Trainees / Participants [participants_count]' },
					{ key: 'language', dbCol: 'language', label: 'Material Language [language]' },
					{ key: 'status', dbCol: 'status', label: 'Workshop Status [status]' },
					{ key: 'tb_used', dbCol: 'tb_used', label: 'Primary Books / TB Used [tb_used]' },
					{ key: 'ab_used', dbCol: 'ab_used', label: 'Secondary Books / AB Used [ab_used]' },
					{ key: 'ab_impl', dbCol: 'ab_impl', label: 'AB Issued to Impl [ab_impl]' },
					{ key: 'trainee_paid_books', dbCol: 'custom_data_json.trainee_paid_books', label: 'Books Paid by Trainee [trainee_paid_books]' },
					{ key: 'cancel_reason', dbCol: 'cancel_reason', label: 'Notes / Cancellation Reason [cancel_reason]' },
					{ key: 'story_caption', dbCol: 'caption_text', label: 'Story / Testimony Text [eemts_stories.caption_text]' },
					{ key: 'direct_quote', dbCol: 'direct_quote', label: 'Direct Quote [eemts_stories.direct_quote]' },
					{ key: 'drive_url', dbCol: 'drive_folder_url', label: 'Google Drive Story Folder / Link [eemts_stories.drive_folder_url]' }
				],
				implementations: [
					{ key: '', dbCol: '', label: '-- Ignore Column (Do Not Import) --' },
					{ key: 'code', dbCol: 'code', req: true, label: 'Implementation Code [code]' },
					{ key: 'program', dbCol: 'program_id', label: 'Training Program [program_id]' },
					{ key: 'nation', dbCol: 'nation_id', req: true, label: 'Nation / Country [nation_id]' },
					{ key: 'church', dbCol: 'church', req: true, label: 'Host Church / Class Name [church]' },
					{ key: 'location', dbCol: 'location', label: 'Location / City [location]' },
					{ key: 'coord_name', dbCol: 'coord_name', label: 'Coordinator Name [coord_name]' },
					{ key: 'coord_phone', dbCol: 'coord_phone', label: 'Coordinator Phone [coord_phone]' },
					{ key: 'coord_email', dbCol: 'coord_email', label: 'Coordinator Email [coord_email]' },
					{ key: 'start_date', dbCol: 'start_date', req: true, label: 'Start Date [start_date]' },
					{ key: 'end_date', dbCol: 'grad_date', label: 'End / Graduation Date [grad_date]' },
					{ key: 'grad_date', dbCol: 'grad_date', label: 'Graduation Date [grad_date]' },
					{ key: 'semester', dbCol: 'semester', label: 'Semester [semester]' },
					{ key: 'language', dbCol: 'language', label: 'Material Language [language]' },
					{ key: 'churches', dbCol: 'churches', label: 'Churches Count [churches]' },
					{ key: 'participants', dbCol: 'enrolled_participants', label: 'Participants / Trainees [enrolled_participants]' },
					{ key: 'target', dbCol: 'target_participants', label: 'Target Participants [target_participants]' },
					{ key: 'enrolled', dbCol: 'enrolled_participants', label: 'Enrolled Participants [enrolled_participants]' },
					{ key: 'graduated', dbCol: 'grad_participants', label: 'Graduated Participants [grad_participants]' },
					{ key: 'materials_issued', dbCol: 'materials_issued', label: 'Materials Issued [materials_issued]' },
					{ key: 'materials_issued_by_national', dbCol: 'custom_data_json.materials_issued_by_national', label: 'Issued by National Ministry (Yes/No) [materials_issued_by_national]' },
					{ key: 'materials_used', dbCol: 'materials_used', label: 'Materials Used [materials_used]' },
					{ key: 'continuing', dbCol: 'continuing', label: 'Continuing (Yes/No) [continuing]' },
					{ key: 'reason_text', dbCol: 'reason_text', label: 'Notes / Halt Reason [reason_text]' },
					{ key: 'status', dbCol: 'status', label: 'Implementation Status [status]' },
					{ key: 'story_caption', dbCol: 'caption_text', label: 'Story / Testimony Text [eemts_stories.caption_text]' },
					{ key: 'direct_quote', dbCol: 'direct_quote', label: 'Direct Quote [eemts_stories.direct_quote]' },
					{ key: 'drive_url', dbCol: 'drive_folder_url', label: 'Google Drive Story Folder / Link [eemts_stories.drive_folder_url]' }
				],
				inventory: [
					{ key: '', dbCol: '', label: '-- Ignore / Calculated Column --' },
					{ key: 'matrix_stock', dbCol: 'language + material_type + init_qty', label: 'Init Stock Matrix Column [language, material_type, init_qty]' },
					{ key: 'nation', dbCol: 'nation_id', req: true, label: 'Nation / Country [nation_id]' },
					{ key: 'program', dbCol: 'program_id', label: 'Training Program [program_id]' },
					{ key: 'language', dbCol: 'language', label: 'Material Language [language]' },
					{ key: 'material_type', dbCol: 'material_type', label: 'Material Type (TB / AB) [material_type]' },
					{ key: 'init_qty', dbCol: 'init_qty', label: 'Initial Opening Stock [init_qty]' }
				],
				restocks: [
					{ key: '', dbCol: '', label: '-- Ignore Column (Do Not Import) --' },
					{ key: 'req_code', dbCol: 'req_code', req: true, label: 'Request Code [req_code]' },
					{ key: 'nation', dbCol: 'nation_id', req: true, label: 'Nation / Country [nation_id]' },
					{ key: 'program', dbCol: 'program_id', label: 'Training Program [program_id]' },
					{ key: 'requester_name', dbCol: 'requester_name', label: 'Requester Name [requester_name]' },
					{ key: 'requester_email', dbCol: 'requester_email', label: 'Requester Email [requester_email]' },
					{ key: 'material_type', dbCol: 'material_type', label: 'Material Type (TB / AB) [material_type]' },
					{ key: 'language', dbCol: 'language', label: 'Language [language]' },
					{ key: 'quantity', dbCol: 'quantity', req: true, label: 'Quantity Requested [quantity]' },
					{ key: 'status', dbCol: 'status', label: 'Request Status [status]' },
					{ key: 'tracking_info', dbCol: 'tracking_info', label: 'Waybill / Tracking Info [tracking_info]' },
					{ key: 'approver_email', dbCol: 'approver_email', label: 'Approver Email [approver_email]' },
					{ key: 'notes', dbCol: 'notes', label: 'Notes [notes]' }
				],
				strategic_plans: [
					{ key: '', dbCol: '', label: '-- Ignore Column (Do Not Import) --' },
					{ key: 'matrix_program', dbCol: 'program_id + target_events', label: 'Program Target Matrix Column [program_id, target_events]' },
					{ key: 'nation', dbCol: 'nation_id', req: true, label: 'Nation / Country [nation_id]' },
					{ key: 'program', dbCol: 'program_id', label: 'Training Program [program_id]' },
					{ key: 'plan_year', dbCol: 'plan_year', req: true, label: 'Plan Year (e.g. 2026) [plan_year]' },
					{ key: 'target_events', dbCol: 'target_events', label: 'Target Events Count [target_events]' },
					{ key: 'notes', dbCol: 'notes', label: 'Strategic Notes [notes]' }
				],
				stories: [
					{ key: '', dbCol: '', label: '-- Ignore Column (Do Not Import) --' },
					{ key: 'record_code', dbCol: 'record_code', req: true, label: 'Linked Workshop / Impl Code [record_code]' },
					{ key: 'record_type', dbCol: 'record_type', label: 'Record Type (workshop / implementation) [record_type]' },
					{ key: 'program', dbCol: 'program_id', label: 'Training Program [program_id]' },
					{ key: 'nation', dbCol: 'nation_id', label: 'Nation / Country [nation_id]' },
					{ key: 'story_title', dbCol: 'story_title', label: 'Story Title [story_title]' },
					{ key: 'story_type', dbCol: 'story_type', label: 'Story Category [story_type]' },
					{ key: 'subject_role', dbCol: 'subject_role', label: 'Subject Role [subject_role]' },
					{ key: 'story_caption', dbCol: 'caption_text', label: 'Story / Testimony Caption [caption_text]' },
					{ key: 'direct_quote', dbCol: 'direct_quote', label: 'Direct Quote [direct_quote]' },
					{ key: 'multiplication_depth', dbCol: 'multiplication_depth', label: 'Multiplication Depth [multiplication_depth]' },
					{ key: 'consent_status', dbCol: 'consent_status', label: 'Consent Status [consent_status]' },
					{ key: 'drive_url', dbCol: 'drive_folder_url', label: 'Google Drive Photo / Folder URL [drive_folder_url]' }
				],
				users: [
					{ key: '', dbCol: '', label: '-- Ignore Column (Do Not Import) --' },
					{ key: 'full_name', dbCol: 'full_name', req: true, label: 'Full Name [full_name]' },
					{ key: 'first_name', dbCol: 'first_name', label: 'First Name [first_name]' },
					{ key: 'last_name', dbCol: 'last_name', label: 'Last Name [last_name]' },
					{ key: 'email', dbCol: 'email', req: true, label: 'Email Address [email]' },
					{ key: 'role', dbCol: 'role', req: true, label: 'Leadership / Ministry Role [role]' },
					{ key: 'nation', dbCol: 'nation', label: 'Assigned Nation [nation]' },
					{ key: 'phone_country_code', dbCol: 'phone_country_code', label: 'Phone Dial Code [phone_country_code]' },
					{ key: 'phone_number', dbCol: 'phone_number', label: 'Phone Number [phone_number]' },
					{ key: 'jurisdiction_scope', dbCol: 'jurisdiction_scope', label: 'Jurisdiction Scope [jurisdiction_scope]' },
					{ key: 'programs', dbCol: 'program_ids', label: 'Restricted Programs [program_ids]' },
					{ key: 'is_comms', dbCol: 'is_comms', label: 'Communications Role (1/0) [is_comms]' }
				],
				team: [
					{ key: '', dbCol: '', label: '-- Ignore Column (Do Not Import) --' },
					{ key: 'nation', dbCol: 'scope_key', req: true, label: 'Nation / Scope Name [scope_key]' },
					{ key: 'scope_type', dbCol: 'scope_type', label: 'Scope Type [scope_type]' },
					{ key: 'group_type', dbCol: 'group_type', label: 'Group Type (board / staff) [group_type]' },
					{ key: 'full_name', dbCol: 'full_name', req: true, label: 'Member Full Name [full_name]' },
					{ key: 'role_title', dbCol: 'role_title', req: true, label: 'Board / Staff Title [role_title]' },
					{ key: 'phone_number', dbCol: 'phone_number', label: 'Phone Number [phone_number]' },
					{ key: 'year_joined', dbCol: 'year_joined', label: 'Year Joined [year_joined]' },
					{ key: 'expertise_area', dbCol: 'expertise_area', label: 'Expertise Area [expertise_area]' },
					{ key: 'member_status', dbCol: 'member_status', label: 'Status (Current / Left) [member_status]' },
					{ key: 'year_left', dbCol: 'year_left', label: 'Year Left [year_left]' },
					{ key: 'affiliation', dbCol: 'affiliation', label: 'Church / Org Affiliation [affiliation]' },
					{ key: 'city', dbCol: 'city', label: 'City [city]' },
					{ key: 'bio', dbCol: 'bio', label: 'Short Bio [bio]' }
				],
				profiles_geography: [
					{ key: '', dbCol: '', label: '-- Ignore Column (Do Not Import) --' },
					{ key: 'continent', dbCol: 'continent_id', label: 'Continent Name [continent_id]' },
					{ key: 'region', dbCol: 'region_id', label: 'Region Name [region_id]' },
					{ key: 'nation', dbCol: 'name', req: true, label: 'Nation Name [name]' },
					{ key: 'iso_code', dbCol: 'iso_code', label: 'ISO-3 Code [iso_code]' },
					{ key: 'nd_name', dbCol: 'nd_name', label: 'National Director Name [nd_name]' },
					{ key: 'nd_email', dbCol: 'nd_email', label: 'National Director Email [nd_email]' },
					{ key: 'coord_name', dbCol: 'coord_name', label: 'Coordinator Name [coord_name]' },
					{ key: 'coord_email', dbCol: 'coord_email', label: 'Coordinator Email [coord_email]' },
					{ key: 'ee_started_year', dbCol: 'ee_started_year', label: 'EE Started Year [ee_started_year]' },
					{ key: 'multiplying_status', dbCol: 'multiplying_status', label: 'Multiplying Status [multiplying_status]' },
					{ key: 'multiplying_year', dbCol: 'multiplying_year', label: 'Multiplying Year [multiplying_year]' },
					{ key: 'gov_reg_status', dbCol: 'gov_reg_status', label: 'Gov Registration Status [gov_reg_status]' },
					{ key: 'gov_reg_year', dbCol: 'gov_reg_year', label: 'Gov Registration Year [gov_reg_year]' },
					{ key: 'gov_reg_number', dbCol: 'gov_reg_number', label: 'Gov Registration Number [gov_reg_number]' },
					{ key: 'office_city', dbCol: 'office_city', label: 'National Office City [office_city]' },
					{ key: 'about_summary', dbCol: 'about_summary', label: 'About Ministry Summary [about_summary]' },
					{ key: 'prayer_focus', dbCol: 'prayer_focus', label: 'Prayer Focus [prayer_focus]' }
				]
			};

			var HEADER_SYNONYMS = {
				code: ['event code', 'workshop code', 'impl code', 'implementation code', 'record code', 'code', 'ref'],
				req_code: ['request code', 'req code', 'restock code', 'code'],
				program: ['training program', 'program', 'course', 'curriculum'],
				nation: ['nation (auto)', 'nation auto', 'nation', 'country', 'nation name', 'country name', 'scope key'],
				continent: ['continent', 'continent name'],
				region: ['region', 'region name', 'subregion'],
				iso_code: ['iso', 'iso code', 'iso3', 'country code'],
				start_date: ['start dates', 'start date', 'startdate', 'date started', 'event date', 'start'],
				end_date: ['end dates', 'end date', 'enddate', 'date ended', 'completion date', 'finish date', 'end'],
				grad_date: ['expected / actual graduation date', 'expected graduation date', 'actual graduation date', 'graduation date', 'grad dates', 'grad date', 'dist date', 'distribution date'],
				host: ['host church / org', 'host church / leader', 'host church', 'host', 'leader', 'facilitator', 'trainer'],
				church: ['host church / org', 'host church', 'church name', 'class name', 'church', 'host'],
				location: ['location / venue / city', 'location / city', 'location', 'venue', 'city', 'town', 'district', 'address'],
				churches: ['churches (# churches)', 'churches (#churches)', '# churches', '#churches', 'no of churches', 'no. of churches', 'number of churches', 'churches trained', 'churches', 'church count', 'local churches'],
				participants: ['trainees (# participants)', 'trainees (#participants)', '# participants (trainees)', '#participants (trainees)', 'participants (trainees)', '# participants', '#participants', '# trainees', '#trainees', 'participants', 'trainees', 'teachers trained', 'trained', 'attendance', 'attendees'],
				target: ['target children', 'target youth', 'target participants', 'target'],
				enrolled: ['actual enrolled', 'current enrolled', 'enrolled participants', 'enrolled', 'being taught'],
				graduated: ['graduated children', 'graduated participants', 'graduated', 'grads', 'grad children'],
				materials_issued: ['abs issued', 'ab issued', 'materials issued', 'books issued', 'issued'],
				materials_used: ['abs used', 'materials used', 'books used'],
				continuing: ['continuing (yes/no)', 'continuing next semester', 'continuing', 'continue', 'next semester'],
				reason_text: ['halt / no-continue reason', 'halt reason', 'non-continue reason', 'reason', 'notes'],
				cancel_reason: ['notes / cancellation reason', 'cancellation reason', 'cancel reason', 'notes', 'reason'],
				semester: ['current semester', 'semester', 'sem', 'term'],
				status: ['semester status', 'workshop status', 'implementation status', 'status', 'state', 'stage'],
				tb_used: ['tbs used', 'tb used', 'primary book', 'teacher book', 'teachers book'],
				ab_used: ['abs used', 'ab used', 'secondary book', 'activity book', 'workbook'],
				ab_impl: ['ab implementation', 'ab impl.', 'ab impl', 'ab to impl'],
				trainee_paid_books: ['books paid by trainee', 'trainee paid books', 'paid by trainee'],
				materials_issued_by_national: ['issued by national ministry', 'issued by national', 'materials issued by national', 'national issued'],
				init_qty: ['init qty', 'initial opening stock', 'initial stock', 'opening stock', 'quantity', 'qty', 'stock'],
				quantity: ['quantity requested', 'quantity', 'qty', 'books requested', 'amount'],
				language: ['material language', 'language', 'lang'],
				material_type: ['material type', 'material', 'book type'],
				plan_year: ['plan year', 'target year', 'year'],
				target_events: ['target events', 'planned events', 'annual target', 'events target'],
				record_code: ['linked workshop / impl code', 'record code', 'event code', 'workshop code', 'impl code', 'code'],
				record_type: ['record type', 'entity type', 'type'],
				story_title: ['story title', 'title', 'headline'],
				story_type: ['story category', 'story type'],
				subject_role: ['subject role', 'person role'],
				story_caption: ['story / testimony text', 'story / testimony caption', 'story caption', 'testimony', 'caption', 'narrative', 'summary'],
				direct_quote: ['direct quote', 'quote'],
				multiplication_depth: ['multiplication depth', 'generations', 'gen', 'depth'],
				consent_status: ['consent status', 'consent', 'safeguarding'],
				drive_url: ['google drive story folder / link', 'google drive story folder', 'drive folder link', 'stories?', 'stories', 'story folder', 'stories folder', 'story link', 'stories link', 'google drive folder', 'drive link', 'drive url', 'google drive', 'photo link', 'photos', 'folder', 'media', 'drive'],
				full_name: ['member full name', 'full name', 'name', 'leader name', 'member name', 'user name'],
				first_name: ['first name', 'given name'],
				last_name: ['last name', 'surname', 'family name'],
				email: ['email address', 'email', 'user email'],
				role: ['leadership / ministry role', 'user role', 'role', 'position'],
				phone_country_code: ['phone dial code', 'phone code', 'dial code', 'country dial'],
				phone_number: ['phone number', 'phone', 'mobile', 'whatsapp', 'telephone'],
				jurisdiction_scope: ['jurisdiction scope', 'jurisdiction', 'scope'],
				programs: ['restricted programs', 'allowed programs', 'assigned programs', 'programs'],
				is_comms: ['communications role', 'is comms', 'comms'],
				group_type: ['group type', 'group', 'board or staff', 'category'],
				role_title: ['board / staff title', 'role title', 'board role', 'staff title', 'title'],
				year_joined: ['year joined', 'joined', 'start year'],
				expertise_area: ['expertise area', 'expertise', 'specialty'],
				member_status: ['member status', 'active status'],
				year_left: ['year left', 'left year'],
				affiliation: ['church / org affiliation', 'affiliation', 'organization', 'home church'],
				city: ['office city', 'city', 'town'],
				bio: ['short bio', 'biography', 'bio', 'profile'],
				nd_name: ['national director name', 'national director', 'nd name'],
				nd_email: ['national director email', 'nd email'],
				coord_name: ['teacher / coordinator name', 'coordinator name', 'coordinator', 'coord name'],
				coord_phone: ['coordinator phone number', 'coordinator phone', 'coord phone'],
				coord_email: ['coordinator email address', 'coordinator email', 'coord email'],
				ee_started_year: ['ee started year', 'ee started', 'founded year'],
				multiplying_status: ['multiplying status', 'nation status', 'stage'],
				multiplying_year: ['multiplying year'],
				gov_reg_status: ['gov registration status', 'gov reg status', 'registration status', 'legal status'],
				gov_reg_year: ['gov registration year', 'gov reg year', 'registration year'],
				gov_reg_number: ['gov registration number', 'gov reg number', 'registration number', 'reg number'],
				office_city: ['national office city', 'office city', 'headquarters'],
				about_summary: ['about ministry summary', 'about summary', 'about', 'overview'],
				prayer_focus: ['prayer focus', 'prayer'],
				requester_name: ['requester name', 'requested by'],
				requester_email: ['requester email'],
				tracking_info: ['waybill / tracking info', 'tracking info', 'tracking', 'waybill'],
				approver_email: ['approver email', 'approver'],
				notes: ['notes', 'remarks', 'comments']
			};

			var CALCULATED_IGNORE_HEADERS = [
				'tb total', 'ab total', 'month', 'quarter', 'year',
				'total curr tb', 'total curr ab', 'curr tb', 'curr ab',
				'total used tb', 'total used ab', 'used tb', 'used ab'
			];

			function normalizeHeaderForMatch(rawH) {
				return String(rawH || '')
					.replace(/^\uFEFF/, '')
					.replace(new RegExp('\\[[^\\]]+\\]', 'g'), ' ')
					.toLowerCase()
					.replace(new RegExp('[_/\\\\-]+', 'g'), ' ')
					.replace(/[^\w\s#?+]/g, ' ')
					.replace(/\s+/g, ' ')
					.trim();
			}

			function isWideInventoryMatrixHeader(headerText) {
				var norm = String(headerText || '').trim();
				if (!norm || /^total\s+/i.test(norm) || /curr|used|remaining/i.test(norm)) return false;
				if (/^(?:init(?:ial)?|opening)\s+(?:tb|ab|teacher\x27?s?\s*books?|activity\s*books?)$/i.test(norm)) return true;
				if (/^(?:init(?:ial)?|opening)?\s*[A-Za-z\(\)\-\s]+?\s+(?:tb|ab|teacher\x27?s?\s*books?|activity\s*books?)$/i.test(norm)) return true;
				if (/^(?:init(?:ial)?|opening)?\s*(?:tb|ab)\s*[\(\-\s]+[A-Za-z\(\)\-\s]+[\)]?$/i.test(norm)) return true;
				return false;
			}

			function isWideProgramMatrixHeader(headerText) {
				var norm = String(headerText || '').toLowerCase().trim();
				var progs = (window.EEMTS_IMPORTER_CFG && Array.isArray(window.EEMTS_IMPORTER_CFG.programs)) ? window.EEMTS_IMPORTER_CFG.programs : [];
				return progs.some(function (p) {
					return p.name === norm || p.prefix === norm;
				});
			}

			function parseDelimitedRows(text) {
				var cleanText = String(text || '').replace(/^\uFEFF/, '');
				var rows = [];
				var row = [];
				var cur = '';
				var inQ = false;
				var firstLine = cleanText.split(/\r\n|\r|\n/)[0] || '';
				var delim = (firstLine.indexOf('\t') !== -1 && firstLine.indexOf(',') === -1) ? '\t' : ',';
				for (var i = 0; i < cleanText.length; i++) {
					var ch = cleanText[i];
					var nx = cleanText[i + 1];
					if (inQ) {
						if (ch === '"' && nx === '"') { cur += '"'; i++; }
						else if (ch === '"') { inQ = false; }
						else { cur += ch; }
					} else {
						if (ch === '"') { inQ = true; }
						else if (ch === delim) { row.push(cur.trim()); cur = ''; }
						else if (ch === '\n' || ch === '\r') {
							if (ch === '\r' && nx === '\n') i++;
							row.push(cur.trim());
							if (row.some(function (c) { return c !== ''; })) rows.push(row);
							row = []; cur = '';
						} else { cur += ch; }
					}
				}
				if (cur.length > 0 || row.length > 0) {
					row.push(cur.trim());
					if (row.some(function (c) { return c !== ''; })) rows.push(row);
				}
				return rows;
			}

			/**
			 * Analyzes up to 5 non-empty sample values in a column to infer its semantic data type.
			 */
			function profileColumnSamples(colIdx, dataRows) {
				var samples = [];
				for (var r = 0; r < dataRows.length && samples.length < 5; r++) {
					var v = (dataRows[r] && dataRows[r][colIdx] != null) ? String(dataRows[r][colIdx]).trim() : '';
					if (v !== '' && !/^(true|false|n\/a|-|—)$/i.test(v)) samples.push(v);
				}
				var prof = {
					hasSamples: samples.length > 0,
					isDate: false,
					isEmail: false,
					isPhone: false,
					isDriveUrl: false,
					isYesNo: false,
					isStatus: false,
					isCode: false,
					isNation: false,
					isProgram: false,
					isNumeric: false,
					isLanguage: false
				};
				if (!samples.length) return prof;

				var knownNations = (window.EEMTS_IMPORTER_CFG && Array.isArray(window.EEMTS_IMPORTER_CFG.nations)) ? window.EEMTS_IMPORTER_CFG.nations : [];
				var knownProgs = (window.EEMTS_IMPORTER_CFG && Array.isArray(window.EEMTS_IMPORTER_CFG.programs)) ? window.EEMTS_IMPORTER_CFG.programs : [];

				var dateHits = 0, emailHits = 0, phoneHits = 0, driveHits = 0, ynHits = 0, statusHits = 0, codeHits = 0, natHits = 0, progHits = 0, numHits = 0, langHits = 0;
				samples.forEach(function (s) {
					var sl = s.toLowerCase();
					if (/^(?:\d{4}[-\/]\d{1,2}[-\/]\d{1,2}|\d{1,2}[-\/]\d{1,2}[-\/]\d{2,4}|\d{1,2}-[A-Za-z]{3}-\d{2,4})$/.test(s)) dateHits++;
					if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) emailHits++;
					if (/^\+?[\d\s().-]{7,20}$/.test(s) && s.replace(/\D/g, '').length >= 7 && !/^\d{4}-\d{2}-\d{2}$/.test(s)) phoneHits++;
					if (/drive\.google\.com|\/folders\/|\/file\/d\/|^folders\//i.test(s)) driveHits++;
					if (/^(yes|no|y|n)$/i.test(s)) ynHits++;
					if (/^(scheduled|confirmed|pending|completed|cancelled|currently ongoing|ongoing|graduated|halted)$/i.test(s)) statusHits++;
					if (/^(?:HFK|IMP|DSC|XEE|FTK|EE4G|CEE|FLP|WVR|JEE|EVE|WAWL|PEE|SYF|CAS|RSK)-[A-Z0-9-]+$/i.test(s)) codeHits++;
					if (knownNations.indexOf(sl) !== -1 || sl === 'united states' || sl === 'czechia') natHits++;
					if (knownProgs.some(function (p) { return p.name === sl || p.prefix === sl; })) progHits++;
					if (/^[\d,]+(?:\.\d+)?$/.test(s)) numHits++;
					if (/^(english|french|african french|swahili|kiswahili|portuguese|spanish|arabic|mandarin|amharic|oromo|kirundi|chichewa|afrikaans)/i.test(sl)) langHits++;
				});

				var half = Math.ceil(samples.length / 2);
				prof.isDate = dateHits >= half;
				prof.isEmail = emailHits >= half;
				prof.isPhone = phoneHits >= half;
				prof.isDriveUrl = driveHits >= 1;
				prof.isYesNo = ynHits >= half;
				prof.isStatus = statusHits >= half;
				prof.isCode = codeHits >= half;
				prof.isNation = natHits >= half;
				prof.isProgram = progHits >= half;
				prof.isNumeric = numHits >= half && !prof.isPhone && !prof.isDate;
				prof.isLanguage = langHits >= half;
				return prof;
			}

			/**
			 * Scores every candidate target field for a column by combining header lexical similarity
			 * and sample data type compatibility.
			 */
			function scoreColumnCandidates(colHeader, dsKey, sampleProf) {
				var rawH = String(colHeader || '').trim();
				var norm = normalizeHeaderForMatch(rawH);
				var results = [];
				if (!norm) return results;
				if (dsKey !== 'strategic_plans' && CALCULATED_IGNORE_HEADERS.indexOf(norm) !== -1) {
					return results;
				}
				if (dsKey === 'inventory') {
					if (/^total\s+/i.test(norm)) return results;
					if (isWideInventoryMatrixHeader(rawH)) {
						return [{ key: 'matrix_stock', score: 120, reason: 'Matrix Stock Header' }];
					}
				}
				if (dsKey === 'strategic_plans' && isWideProgramMatrixHeader(rawH)) {
					return [{ key: 'matrix_program', score: 120, reason: 'Program Matrix Header' }];
				}

				var allowed = (TARGET_FIELDS_BY_DATASET[dsKey] || []).map(function (f) { return f.key; }).filter(Boolean);
				var hTokens = norm.split(' ').filter(Boolean);

				allowed.forEach(function (fKey) {
					var syns = HEADER_SYNONYMS[fKey] || [fKey.replace(/_/g, ' ')];
					var score = 0;
					var reason = '';

					// 1. Lexical header scoring
					for (var s = 0; s < syns.length; s++) {
						var cand = normalizeHeaderForMatch(syns[s]);
						if (!cand) continue;
						if (norm === cand) {
							if (100 > score) { score = 100; reason = 'Exact Header'; }
						} else if (cand.length >= 4 && norm.slice(-cand.length) === cand) {
							var sufScore = 84 + Math.min(10, Math.floor(cand.length / 3));
							if (sufScore > score) { score = sufScore; reason = 'Suffix Match'; }
						} else if (cand.length >= 4 && norm.indexOf(cand) !== -1) {
							var subScore = 66 + Math.min(12, Math.floor(cand.length / 2));
							if (subScore > score) { score = subScore; reason = 'Header Match'; }
						} else {
							var cTokens = cand.split(' ').filter(function (t) { return t.length >= 3; });
							if (cTokens.length > 0) {
								var overlap = cTokens.filter(function (t) { return hTokens.indexOf(t) !== -1; }).length;
								if (overlap > 0 && overlap === cTokens.length) {
									var tokScore = 62 + overlap * 4;
									if (tokScore > score) { score = tokScore; reason = 'Token Match'; }
								}
							}
						}
					}

					// 2. Sample data type boost / penalty when sample rows exist
					if (sampleProf && sampleProf.hasSamples) {
						if (['start_date', 'end_date', 'grad_date'].indexOf(fKey) !== -1) {
							if (sampleProf.isDate) { score += 22; reason = reason || 'Date Sample'; }
							else if (sampleProf.isNumeric || sampleProf.isEmail) score -= 40;
						}
						if (['email', 'coord_email', 'nd_email', 'requester_email', 'approver_email'].indexOf(fKey) !== -1) {
							if (sampleProf.isEmail) { score += 28; reason = reason || 'Email Sample'; }
							else score -= 35;
						}
						if (['phone_number', 'coord_phone'].indexOf(fKey) !== -1) {
							if (sampleProf.isPhone) { score += 28; reason = reason || 'Phone Sample'; }
							else if (sampleProf.isEmail || sampleProf.isDate) score -= 35;
						}
						if (fKey === 'drive_url') {
							if (sampleProf.isDriveUrl) { score += 30; reason = reason || 'Drive Link'; }
						}
						if (['continuing', 'materials_issued_by_national'].indexOf(fKey) !== -1) {
							if (sampleProf.isYesNo) { score += 24; reason = reason || 'Yes/No Sample'; }
						}
						if (fKey === 'status') {
							if (sampleProf.isStatus) { score += 26; reason = reason || 'Status Sample'; }
						}
						if (['code', 'record_code', 'req_code'].indexOf(fKey) !== -1) {
							if (sampleProf.isCode) { score += 26; reason = reason || 'Code Pattern'; }
						}
						if (fKey === 'nation') {
							if (sampleProf.isNation) { score += 26; reason = reason || 'Nation Sample'; }
						}
						if (fKey === 'program') {
							if (sampleProf.isProgram) { score += 26; reason = reason || 'Program Sample'; }
						}
						if (fKey === 'language') {
							if (sampleProf.isLanguage) { score += 22; reason = reason || 'Language Sample'; }
						}
						if (['churches', 'participants', 'target', 'enrolled', 'graduated', 'tb_used', 'ab_used', 'ab_impl', 'trainee_paid_books', 'materials_issued', 'materials_used', 'init_qty', 'quantity', 'target_events'].indexOf(fKey) !== -1) {
							if (sampleProf.isNumeric) { score += 14; reason = reason || 'Numeric Sample'; }
							else if (sampleProf.isDate || sampleProf.isEmail || sampleProf.isDriveUrl) score -= 45;
						}
						if (['host', 'church', 'coord_name', 'full_name', 'location'].indexOf(fKey) !== -1) {
							if (sampleProf.isEmail || sampleProf.isPhone || sampleProf.isDate || sampleProf.isNumeric) score -= 35;
						}
					}

					if (score >= 55) {
						results.push({ key: fKey, score: score, reason: reason || 'Smart Match' });
					}
				});

				results.sort(function (a, b) { return b.score - a.score; });
				return results;
			}

			function guessMappingKey(colHeader, dsKey, sampleProf) {
				var cands = scoreColumnCandidates(colHeader, dsKey, sampleProf || null);
				return cands.length ? cands[0].key : '';
			}

			/**
			 * Conflict-free sheet-wide assignment: assigns highest-confidence matches first so two columns
			 * do not accidentally steal the same target DB column.
			 */
			function autoMapSheetColumns(headers, dataRows, dsKey) {
				var colChoices = new Array(headers.length).fill('');
				var colMeta = new Array(headers.length).fill(null);
				var allPairs = [];

				headers.forEach(function (h, idx) {
					var prof = profileColumnSamples(idx, dataRows);
					var cands = scoreColumnCandidates(h, dsKey, prof);
					cands.forEach(function (c) {
						allPairs.push({ idx: idx, key: c.key, score: c.score, reason: c.reason });
					});
				});

				allPairs.sort(function (a, b) { return b.score - a.score; });
				var usedKeys = {};
				allPairs.forEach(function (pair) {
					if (colChoices[pair.idx] !== '') return;
					var allowMulti = (pair.key === 'matrix_stock' || pair.key === 'matrix_program');
					if (!allowMulti && usedKeys[pair.key]) return;
					colChoices[pair.idx] = pair.key;
					colMeta[pair.idx] = { score: pair.score, reason: pair.reason };
					if (!allowMulti) usedKeys[pair.key] = true;
				});

				return { choices: colChoices, meta: colMeta };
			}

			/**
			 * Scans the top 15 non-empty rows to locate the true header row (e.g., Row 5 in Hope for Kids
			 * Workshop & Implementation sheets where Rows 1-4 are title/KPI banners).
			 */
			function detectTableHeaderAndData(parsedRows, dsKey) {
				if (!parsedRows.length) return { headerRowIdx: 0, headers: [], dataRows: [] };
				var bestIdx = 0;
				var bestScore = -1;
				var limit = Math.min(15, parsedRows.length);
				for (var r = 0; r < limit; r++) {
					var candidate = parsedRows[r];
					var nonEmptyCells = candidate.filter(function (c) { return String(c || '').trim() !== ''; });
					if (nonEmptyCells.length < 2) continue;
					var score = 0;
					for (var cIdx = 0; cIdx < candidate.length; cIdx++) {
						var cell = String(candidate[cIdx] || '').trim();
						if (!cell) continue;
						var mk = guessMappingKey(cell, dsKey, null);
						if (mk !== '') score += 3;
						if (/^(event code|implementation code|impl\.?\s*code|nation|start dates?|end dates?|graduation date|host church|church name|current semester|#\s*churches|#\s*participants|trainees|semester status|status|tb used|ab used|init\s+)/i.test(cell)) {
							score += 4;
						}
					}
					if (score > bestScore) {
						bestScore = score;
						bestIdx = r;
					}
				}
				if (bestScore <= 0) bestIdx = 0;
				return {
					headerRowIdx: bestIdx,
					headers: parsedRows[bestIdx] || [],
					dataRows: parsedRows.slice(bestIdx + 1)
				};
			}

			function colIndexToLetter(idx) {
				var n = idx + 1;
				var letters = '';
				while (n > 0) {
					var rem = (n - 1) % 26;
					letters = String.fromCharCode(65 + rem) + letters;
					n = Math.floor((n - 1) / 26);
				}
				return letters;
			}

			function updateDbSchemaGuide() {
				var guideEl = document.getElementById('imp-db-schema-guide');
				if (!guideEl) return;
				var dsKey = document.getElementById('imp-target-dataset')?.value || 'workshops';
				var fields = (TARGET_FIELDS_BY_DATASET[dsKey] || []).filter(function (f) { return f.key !== ''; });
				var tableLabel = DATASET_TARGET_TABLES[dsKey] || 'wp_eemts_records';

				var mappedKeys = {};
				var mappedCount = 0;
				document.querySelectorAll('.imp-col-sel').forEach(function (sel) {
					if (sel.value) {
						mappedKeys[sel.value] = true;
						mappedCount++;
					}
				});

				var chipsHtml = fields.map(function (f) {
					var isDone = Boolean(mappedKeys[f.key]);
					var cls = isDone ? 'eemts-adm-pill-ok' : (f.req ? 'eemts-adm-pill-warn' : 'eemts-adm-pill-neutral');
					var prefix = isDone ? '✓ ' : (f.req ? '* ' : '');
					return '<span class="eemts-adm-pill ' + cls + '" style="font-size:11.5px;">'
						+ prefix + f.label.replace(/\s*\[.*\]$/, '') + ' <code style="font-size:10.5px;background:rgba(0,0,0,0.06);padding:1px 4px;border-radius:4px;">' + f.dbCol + '</code>'
						+ '</span>';
				}).join('');

				guideEl.innerHTML = ''
					+ '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px;">'
					+ '  <span style="font-size:12.5px;font-weight:700;color:#003595;">Target EEMTS Database Table: <code style="background:#ebf0f9;padding:2px 7px;border-radius:6px;">' + tableLabel + '</code> &nbsp;<span class="eemts-adm-pill eemts-adm-pill-blue">' + mappedCount + ' Column(s) Matched</span></span>'
					+ '  <span style="font-size:11.5px;color:var(--ee-muted);"><strong>✓</strong> Mapped &nbsp;&bull;&nbsp; <strong>*</strong> Recommended &nbsp;&bull;&nbsp; Select any dropdown below to override</span>'
					+ '</div>'
					+ '<div style="display:flex;flex-wrap:wrap;gap:6px;">' + chipsHtml + '</div>';
			}

			function rebuildColumnMapper() {
				if (!impMapperGrid || !impCsvArea) return;
				var prevSelected = {};
				impMapperGrid.querySelectorAll('.imp-col-sel').forEach(function (sel) {
					prevSelected[sel.name] = sel.value;
				});

				var dsKey = document.getElementById('imp-target-dataset')?.value || 'workshops';
				var fields = TARGET_FIELDS_BY_DATASET[dsKey] || TARGET_FIELDS_BY_DATASET.workshops;
				var parsed = parseDelimitedRows(impCsvArea.value || '');
				var detected = detectTableHeaderAndData(parsed, dsKey);
				var headers = detected.headers;
				var firstRow = detected.dataRows.length ? detected.dataRows[0] : [];

				if (!headers.length) {
					impMapperGrid.innerHTML = '<div class="eemts-adm-muted" style="font-size:12.5px;">Return to Step 1 and paste spreadsheet rows or fetch a Google Sheet first.</div>';
					updateDbSchemaGuide();
					return;
				}

				var autoRes = autoMapSheetColumns(headers, detected.dataRows, dsKey);
				var bannerNote = detected.headerRowIdx > 0
					? '<div style="grid-column:1 / -1;background:#ebf0f9;border:1px solid #cfe0f5;border-radius:12px;padding:8px 12px;font-size:12px;color:#003595;font-weight:600;">Smart Header Detection: Automatically skipped ' + detected.headerRowIdx + ' title/banner row(s) above the table headers.</div>'
					: '';

				impMapperGrid.innerHTML = bannerNote + headers.map(function (h, idx) {
					var fieldName = 'col_map[' + idx + ']';
					var hasManual = Object.prototype.hasOwnProperty.call(prevSelected, fieldName);
					var chosen = hasManual ? prevSelected[fieldName] : (autoRes.choices[idx] || '');
					var meta = (!hasManual && autoRes.meta[idx]) ? autoRes.meta[idx] : null;
					var isMatched = chosen !== '';
					var isMatrix = chosen === 'matrix_stock' || chosen === 'matrix_program';
					var isCurrCol = dsKey === 'inventory' && /^curr(?:ent)?\s+/i.test(String(h || '').trim());
					var pillCls = isMatrix ? 'eemts-adm-pill-blue' : (isMatched ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-neutral');
					var pillTxt = isMatrix
						? (chosen === 'matrix_stock' ? 'Init Stock (Auto)' : 'Matrix Auto')
						: (isMatched ? (meta && meta.reason ? meta.reason : 'Mapped') : (isCurrCol ? 'Curr Stock (Calc)' : 'Ignored'));

					var sampleVal = (firstRow[idx] != null && String(firstRow[idx]).trim() !== '')
						? String(firstRow[idx]).trim()
						: '';
					if (sampleVal.length > 42) sampleVal = sampleVal.slice(0, 39) + '...';

					var optsHtml = fields.map(function (f) {
						return '<option value="' + f.key + '"' + (f.key === chosen ? ' selected' : '') + '>' + f.label + '</option>';
					}).join('');

					var escImp = function (v) {
						return String(v == null ? '' : v)
							.replace(/&/g, '&amp;')
							.replace(/</g, '&lt;')
							.replace(/>/g, '&gt;')
							.replace(/"/g, '&quot;')
							.replace(/'/g, '&#39;');
					};

					var colLetter = colIndexToLetter(idx);
					return '<div class="imp-map-card" style="background:#ffffff;border:1.5px solid ' + (isMatched ? '#81a7a1' : 'var(--ee-border)') + ';border-radius:11px;padding:10px 12px;">'
						+ '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px;margin-bottom:4px;">'
						+ '  <div style="font-size:12.5px;font-weight:700;color:#231f20;line-height:1.3;word-break:break-word;">'
						+ '    <span style="display:inline-block;background:#eef2f6;color:#4a5568;font-size:10.5px;font-weight:700;padding:1px 6px;border-radius:5px;margin-right:5px;">Col ' + colLetter + '</span>'
						+      escImp(h || ('Column ' + (idx + 1)))
						+ '  </div>'
						+ '  <span class="eemts-adm-pill imp-card-pill ' + pillCls + '" style="flex-shrink:0;">' + escImp(pillTxt) + '</span>'
						+ '</div>'
						+ '<div style="font-size:11px;color:var(--ee-muted);margin-bottom:7px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">'
						+ (sampleVal ? ('Sample: <code style="color:#231f20;">' + escImp(sampleVal) + '</code>') : 'Sample: <span>(empty in row 1)</span>')
						+ '</div>'
						+ '<label for="imp-col-sel-' + idx + '" style="display:block;font-size:10.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.04em;color:#003595;margin-bottom:3px;">Target EEMTS Database Column:</label>'
						+ '<input type="hidden" name="col_header[' + idx + ']" value="' + escImp(h) + '">'
						+ '<select id="imp-col-sel-' + idx + '" name="' + fieldName + '" class="eemts-adm-select imp-col-sel">' + optsHtml + '</select>'
						+ '</div>';
				}).join('');

				impMapperGrid.querySelectorAll('.imp-col-sel').forEach(function (sel) {
					sel.addEventListener('change', function () {
						var card = sel.closest('.imp-map-card');
						var pill = card ? card.querySelector('.imp-card-pill') : null;
						var val = sel.value;
						var isM = val !== '';
						var isMat = val === 'matrix_stock' || val === 'matrix_program';
						if (card) card.style.borderColor = isM ? '#81a7a1' : 'var(--ee-border)';
						if (pill) {
							pill.className = 'eemts-adm-pill imp-card-pill ' + (isMat ? 'eemts-adm-pill-blue' : (isM ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-neutral'));
							pill.textContent = isMat ? (val === 'matrix_stock' ? 'Init Stock (Auto)' : 'Matrix Auto') : (isM ? 'Manual Map' : 'Ignored');
						}
						updateDbSchemaGuide();
					});
				});

				updateDbSchemaGuide();
			}

			function renderDryRunPreview() {
				if (!impPreviewBox || !impCsvArea) return;
				var dsKey = document.getElementById('imp-target-dataset')?.value || 'workshops';
				var parsed = parseDelimitedRows(impCsvArea.value || '');
				var detected = detectTableHeaderAndData(parsed, dsKey);
				if (detected.dataRows.length < 1) {
					impPreviewBox.innerHTML = '<div class="eemts-adm-alert eemts-adm-alert-error">Add a header row and at least 1 data row in Step 1 before previewing.</div>';
					return;
				}
				var headers = detected.headers;
				var dataRows = detected.dataRows;
				var sels = Array.from(document.querySelectorAll('.imp-col-sel'));
				var mapByIdx = sels.map(function (s) { return s.value; });
				var codeIdx = mapByIdx.indexOf('code');
				var reqCodeIdx = mapByIdx.indexOf('req_code');
				var emailIdx = mapByIdx.indexOf('email');
				var natIdx = mapByIdx.indexOf('nation');
				var defNat = (document.getElementById('imp-default-nation')?.value || '').trim().toLowerCase();
				var knownNations = (window.EEMTS_IMPORTER_CFG && Array.isArray(window.EEMTS_IMPORTER_CFG.nations)) ? window.EEMTS_IMPORTER_CFG.nations : [];
				var needsNation = (['users', 'stories'].indexOf(dsKey) === -1);

				var seenKeys = {};
				var newCnt = 0;
				var dupCnt = 0;
				var errCnt = 0;

				var evaluatedRows = dataRows.map(function (r) {
					var rawNat = (natIdx !== -1 && r[natIdx]) ? r[natIdx].trim().toLowerCase() : defNat;
					var natValid = !needsNation || (rawNat !== '' && (knownNations.length === 0 || knownNations.indexOf(rawNat) !== -1 || rawNat === 'united states' || rawNat === 'czechia'));
					if (!natValid) {
						errCnt++;
						return { cells: r, statusBadge: '<span class="eemts-adm-pill eemts-adm-pill-err">Error: Unknown Nation</span>' };
					}
					if (dsKey === 'inventory') {
						var activeLangSet = {};
						for (var ci = 0; ci < headers.length; ci++) {
							if (mapByIdx[ci] === 'matrix_stock' && r[ci]) {
								var numVal = parseInt(String(r[ci]).replace(/\D/g, ''), 10) || 0;
								if (numVal > 0) {
									var langLbl = String(headers[ci]).replace(/^init(?:ial)?\s+/i, '').replace(/\s+(?:tb|ab|teacher.*|activity.*)$/i, '').trim() || 'English';
									activeLangSet[langLbl] = true;
								}
							}
						}
						var activeLangList = Object.keys(activeLangSet);
						newCnt++;
						// Labels come from the CSV's column headers: escape before building HTML.
						var escLang = function (v) {
							return String(v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
						};
						var badgeLbl = activeLangList.length
							? ('Import Initial: ' + activeLangList.map(escLang).join(', '))
							: 'Skip (0 Stock — Add at Setup)';
						return { cells: r, statusBadge: '<span class="eemts-adm-pill ' + (activeLangList.length ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-neutral') + '">' + badgeLbl + '</span>' };
					}
					if (dsKey === 'users') {
						var em = (emailIdx !== -1 && r[emailIdx]) ? r[emailIdx].trim().toLowerCase() : '';
						if (!em || em.indexOf('@') === -1) {
							errCnt++;
							return { cells: r, statusBadge: '<span class="eemts-adm-pill eemts-adm-pill-err">Error: Invalid Email</span>' };
						}
						if (seenKeys[em]) {
							dupCnt++;
							return { cells: r, statusBadge: '<span class="eemts-adm-pill eemts-adm-pill-warn">Deduplicate / Merge</span>' };
						}
						seenKeys[em] = true;
						newCnt++;
						return { cells: r, statusBadge: '<span class="eemts-adm-pill eemts-adm-pill-ok">Ready (Upsert)</span>' };
					}
					var primaryKey = '';
					if (codeIdx !== -1 && r[codeIdx]) primaryKey = r[codeIdx].trim().toUpperCase();
					else if (reqCodeIdx !== -1 && r[reqCodeIdx]) primaryKey = r[reqCodeIdx].trim().toUpperCase();
					else primaryKey = rawNat + '|' + r.slice(0, 4).join('|').toLowerCase();

					if (seenKeys[primaryKey]) {
						dupCnt++;
						return { cells: r, statusBadge: '<span class="eemts-adm-pill eemts-adm-pill-warn">Deduplicate / Merge</span>' };
					}
					seenKeys[primaryKey] = true;
					newCnt++;
					return { cells: r, statusBadge: '<span class="eemts-adm-pill eemts-adm-pill-ok">Ready (Upsert)</span>' };
				});

				var escPreview = function (v) {
					return String(v == null ? '' : v)
						.replace(/&/g, '&amp;')
						.replace(/</g, '&lt;')
						.replace(/>/g, '&gt;')
						.replace(/"/g, '&quot;')
						.replace(/'/g, '&#39;');
				};

				var headCells = '<th>Validation</th>' + headers.map(function (h, i) {
					var mk = mapByIdx[i] || 'ignored';
					return '<th>' + escPreview(h || ('Col ' + (i + 1))) + '<div style="font-size:10px;color:#003595;">→ ' + escPreview(mk) + '</div></th>';
				}).join('');

				var bodyRows = evaluatedRows.slice(0, 12).map(function (ev) {
					return '<tr><td>' + ev.statusBadge + '</td>' + headers.map(function (_, i) {
						return '<td>' + (ev.cells[i] ? escPreview(ev.cells[i]) : '<span class="eemts-adm-muted">—</span>') + '</td>';
					}).join('') + '</tr>';
				}).join('');

				impPreviewBox.innerHTML = '<div class="eemts-adm-alert ' + (errCnt > 0 ? 'eemts-adm-alert-error' : 'eemts-adm-alert-success') + '" style="margin-bottom:12px;">'
					+ '<strong>Step 3 Validation Summary:</strong> ' + newCnt + ' ready row(s), ' + dupCnt + ' duplicate row(s) will merge safely, ' + errCnt + ' row(s) flagged with validation issues.'
					+ '</div>'
					+ '<div style="overflow-x:auto;border:1px solid var(--ee-border);border-radius:12px;">'
					+ '<table class="eemts-adm-table"><thead><tr>' + headCells + '</tr></thead><tbody>' + bodyRows + '</tbody></table>'
					+ '</div>';
			}

			document.getElementById('imp-target-dataset')?.addEventListener('change', function () {
				syncDatasetSpecificUi();
				if (impMapperGrid) impMapperGrid.innerHTML = '';
				rebuildColumnMapper();
			});
			document.getElementById('imp-auto-map-btn')?.addEventListener('click', function () {
				if (impMapperGrid) impMapperGrid.innerHTML = '';
				rebuildColumnMapper();
			});

			impFileInp?.addEventListener('change', function (e) {
				var f = e.target.files && e.target.files[0];
				if (!f) return;
				var reader = new FileReader();
				reader.onload = function (ev) {
					if (impCsvArea) {
						impCsvArea.value = String(ev.target.result || '');
						if (impMapperGrid) impMapperGrid.innerHTML = '';
						setImporterStep('2');
					}
				};
				reader.readAsText(f);
			});

			document.getElementById('imp-fetch-gsheet-btn')?.addEventListener('click', async function () {
				var btn = this;
				var rawUrl = (document.getElementById('imp-gsheet-url')?.value || '').trim();
				var tabName = (document.getElementById('imp-gsheet-tab')?.value || '').trim();
				if (!rawUrl) {
					alert('Please enter a Google Sheets URL or Sheet ID.');
					return;
				}
				var cfgObj = window.EEMTS_IMPORTER_CFG || {};
				btn.disabled = true;
				btn.textContent = 'Fetching...';
				try {
					var resp = await fetch(cfgObj.fetchUrl || '/wp-json/eemts/v1/admin/fetch-gsheet', {
						method: 'POST',
						credentials: 'same-origin',
						headers: {
							'Content-Type': 'application/json',
							'X-WP-Nonce': cfgObj.restNonce || ''
						},
						body: JSON.stringify({ sheetUrl: rawUrl, tabName: tabName })
					});
					var data = await resp.json();
					if (!resp.ok || !data.csv) {
						throw new Error((data && (data.error || data.message)) || ('HTTP ' + resp.status));
					}
					if (impCsvArea) {
						impCsvArea.value = String(data.csv);
						if (impMapperGrid) impMapperGrid.innerHTML = '';
						setImporterStep('2');
					}
				} catch (err) {
					alert('Google Sheets Fetch Notice: ' + err.message);
				} finally {
					btn.disabled = false;
					btn.textContent = 'Fetch Sheet';
				}
			});

			rebuildColumnMapper();
		});
		</script>
		<?php
	}
}
