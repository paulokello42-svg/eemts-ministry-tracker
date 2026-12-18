<?php
namespace EEMTS\Admin\Tabs;

use EEMTS\Admin\AdminMenu;
use EEMTS\Compliance\PrivacyCompliance;
use EEMTS\Database\Installer;
use EEMTS\Frontend\ReactScreens;
use EEMTS\I18n\Translator;
use EEMTS\Mail\SmtpMailer;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Renders the "System Health & Diagnostics" tab inside WP Admin -> EEMTS.
 */
class DiagnosticsTab {

	/**
	 * @param array<string, mixed> $mail_cfg
	 */
	public static function render( string $portal_url, array $mail_cfg, bool $smtp_ready ): void {
		global $wpdb;
		// DEDICATED SYSTEM HEALTH & DIAGNOSTICS TAB (ALL 34 TABLES, INDEXES, CRON & STORAGE)
		$tables = [
			'eemts_continents', 'eemts_regions', 'eemts_nations', 'eemts_zones',
			'eemts_churches', 'eemts_programs', 'eemts_program_levels',
			'eemts_roles', 'eemts_users', 'eemts_user_passkeys', 'eemts_sessions',
			'eemts_code_sequences', 'eemts_workshops', 'eemts_implementations',
			'eemts_stories', 'eemts_story_media', 'eemts_story_comments', 'eemts_multiplication_nodes',
			'eemts_inventory', 'eemts_church_custody', 'eemts_restock_requests',
			'eemts_scope_profiles', 'eemts_scope_team', 'eemts_strategic_plans',
			'eemts_translation_cache', 'eemts_mail_logs', 'eemts_telemetry_events',
			'eemts_audit_logs', 'eemts_system_logs',
			'eemts_custom_fields', 'eemts_rollup_monthly', 'eemts_push_subscriptions',
			'eemts_dq_anomalies', 'eemts_background_jobs',
		];
		$tables_ok  = 0;
		$total_idx  = 0;
		$table_meta = [];
		foreach ( $tables as $tbl ) {
			$full_tbl = $wpdb->prefix . $tbl;
			$exists   = $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $full_tbl ) ) === $full_tbl;
			$count    = $exists ? (int) $wpdb->get_var( $wpdb->prepare( 'SELECT COUNT(*) FROM %i', $full_tbl ) ) : 0;
			$idx_rows = $exists ? ( $wpdb->get_results( $wpdb->prepare( 'SHOW INDEX FROM %i', $full_tbl ) ) ?: [] ) : [];
			$idx_keys = [];
			foreach ( $idx_rows as $ir ) {
				if ( ! empty( $ir->Key_name ) ) {
					$idx_keys[ (string) $ir->Key_name ] = true;
				}
			}
			$idx_cnt    = count( $idx_keys );
			$total_idx += $idx_cnt;
			if ( $exists ) {
				$tables_ok++;
			}
			$table_meta[] = [ 'name' => $full_tbl, 'exists' => $exists, 'count' => $count, 'indexes' => $idx_cnt ];
		}
		$db_ver_saved = (string) get_option( 'eemts_db_version', '0.0.0' );
		$up_dir       = wp_upload_dir();
		$stories_dir  = trailingslashit( $up_dir['basedir'] ) . 'eemts-stories';
		$dir_writable = wp_mkdir_p( $stories_dir ) && is_writable( $stories_dir );
		$shield_ok    = file_exists( trailingslashit( $stories_dir ) . 'index.php' ) && file_exists( trailingslashit( $stories_dir ) . '.htaccess' );
		$cron_mail    = wp_next_scheduled( 'eemts_process_mail_queue' );
		$stale_mail   = SmtpMailer::stale_queue_summary( 15 );
		$cron_drive   = wp_next_scheduled( 'eemts_ingest_drive_story_folder' );
		?>
		<div class="eemts-adm-page-head" style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
			<div>
				<h2 class="eemts-adm-page-title">System Health &amp; Diagnostics</h2>
				<p class="eemts-adm-page-desc">Infrastructure verification across all 34 custom EEMTS tables, MySQL indexes, security shields, PHP runtime, and background workers.</p>
			</div>
			<div style="display:flex;gap:8px;flex-wrap:wrap;">
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
					<input type="hidden" name="action" value="eemts_repair_schema">
					<?php wp_nonce_field( 'eemts_repair_schema_nonce' ); ?>
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm">
						<?php AdminMenu::the_icon( 'wrench', 'eemts-adm-icon-xs' ); ?>
						<span>Verify &amp; Repair Schema / Indexes</span>
					</button>
				</form>
				<a class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=mail' ) ); ?>">
					<?php AdminMenu::the_icon( 'server', 'eemts-adm-icon-xs' ); ?>
					<span>SMTP Auth</span>
				</a>
			</div>
		</div>

		<div class="eemts-adm-grid-4" style="margin-bottom:20px;">
			<div class="eemts-adm-kpi">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'database', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill <?php echo $tables_ok === count( $tables ) ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-err'; ?>"><?php echo $tables_ok === count( $tables ) ? 'All OK' : 'Check'; ?></span></div>
				<div class="eemts-adm-kpi-val eemts-adm-num"><?php echo esc_html( $tables_ok . ' / ' . count( $tables ) ); ?></div>
				<div class="eemts-adm-kpi-lbl">Tables (<?php echo esc_html( (string) $total_idx ); ?> Indexes)</div>
			</div>
			<div class="eemts-adm-kpi">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'server', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-ok">Compatible</span></div>
				<div class="eemts-adm-kpi-val">PHP <?php echo esc_html( PHP_MAJOR_VERSION . '.' . PHP_MINOR_VERSION ); ?></div>
				<div class="eemts-adm-kpi-lbl"><?php echo esc_html( PHP_VERSION . ' • ' . ini_get( 'memory_limit' ) ); ?></div>
			</div>
			<div class="eemts-adm-kpi">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'lock', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill <?php echo function_exists( 'openssl_sign' ) ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-err'; ?>"><?php echo function_exists( 'openssl_sign' ) ? 'Active' : 'Missing'; ?></span></div>
				<div class="eemts-adm-kpi-val">OpenSSL</div>
				<div class="eemts-adm-kpi-lbl">AES-256 &amp; Drive JWT</div>
			</div>
			<div class="eemts-adm-kpi">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'shield-check', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill <?php echo $dir_writable ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-err'; ?>"><?php echo $dir_writable ? 'Writable' : 'Check'; ?></span></div>
				<div class="eemts-adm-kpi-val">Media Store</div>
				<div class="eemts-adm-kpi-lbl"><?php echo $shield_ok ? '.htaccess & index.php active' : 'Upload guards ready'; ?></div>
			</div>
		</div>

		<div class="eemts-adm-card">
			<div class="eemts-adm-card-head">
				<div>
					<h3 class="eemts-adm-card-title">Portal Page, Security &amp; Runtime Environment</h3>
				</div>
			</div>
			<div class="eemts-adm-table-wrap">
				<table class="eemts-adm-table">
					<thead><tr><th>Component</th><th>Status</th><th>Details</th></tr></thead>
					<tbody>
						<tr>
							<td><strong>Full-Canvas Portal Page</strong></td>
							<td><span class="eemts-adm-pill <?php echo $portal_url ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-err'; ?>"><?php echo $portal_url ? 'OK' : 'MISSING'; ?></span></td>
							<td><?php echo $portal_url ? '<a href="' . esc_url( $portal_url ) . '" target="_blank">' . esc_html( $portal_url ) . '</a>' : 'Select "Create Portal Page" in the top bar.'; ?></td>
						</tr>
						<tr>
							<td><strong>Database Schema Version</strong></td>
							<td><span class="eemts-adm-pill <?php echo EEMTS_VERSION === $db_ver_saved ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-warn'; ?>"><?php echo esc_html( 'v' . $db_ver_saved ); ?></span></td>
							<td>Plugin v<?php echo esc_html( EEMTS_VERSION ); ?> &bull; WP <?php echo esc_html( get_bloginfo( 'version' ) ); ?> &bull; MySQL <?php echo esc_html( (string) $wpdb->db_version() ); ?></td>
						</tr>
						<tr>
							<td><strong>Authenticated SMTP Engine</strong></td>
							<td><span class="eemts-adm-pill <?php echo $smtp_ready ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-warn'; ?>"><?php echo $smtp_ready ? 'CONFIGURED' : 'DEFAULT'; ?></span></td>
							<td><?php echo $smtp_ready ? esc_html( $mail_cfg['host'] . ':' . $mail_cfg['port'] ) : 'Configure under SMTP Auth.'; ?></td>
						</tr>
						<tr>
							<td><strong>Upload Directory &amp; PHP Execution Shield</strong></td>
							<td><span class="eemts-adm-pill <?php echo $dir_writable ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-err'; ?>"><?php echo $dir_writable ? 'PROTECTED' : 'ERROR'; ?></span></td>
							<td><code><?php echo esc_html( $stories_dir ); ?></code> (cURL: <?php echo function_exists( 'curl_init' ) ? 'Enabled' : 'Disabled'; ?>, Image Editor: <?php echo function_exists( 'wp_get_image_editor' ) ? 'Ready' : 'Missing'; ?>)</td>
						</tr>
						<tr>
							<td><strong>WP-Cron Background Workers</strong></td>
							<td><span class="eemts-adm-pill <?php echo defined( 'DISABLE_WP_CRON' ) && DISABLE_WP_CRON ? 'eemts-adm-pill-warn' : 'eemts-adm-pill-ok'; ?>"><?php echo defined( 'DISABLE_WP_CRON' ) && DISABLE_WP_CRON ? 'EXTERNAL CRON' : 'ACTIVE'; ?></span></td>
							<td>Mail Queue: <?php echo $cron_mail ? 'Scheduled' : 'On-Demand'; ?> &bull; Drive Sync: <?php echo $cron_drive ? 'Scheduled' : 'On-Demand'; ?></td>
						</tr>
						<tr>
							<td><strong>Mail Queue Freshness</strong></td>
							<td><span class="eemts-adm-pill <?php echo $stale_mail['count'] > 0 ? 'eemts-adm-pill-warn' : 'eemts-adm-pill-ok'; ?>"><?php echo $stale_mail['count'] > 0 ? 'DELAYED' : 'OK'; ?></span></td>
							<td>
								<?php if ( $stale_mail['count'] > 0 ) : ?>
									<?php echo esc_html( sprintf( '%d email(s) have waited more than 15 minutes (oldest due %s UTC). WP-Cron only runs when the site gets visits: set up a real server cron (see the Admin Guide, "Background jobs").', $stale_mail['count'], $stale_mail['oldestDueUtc'] ) ); ?>
								<?php else : ?>
									No queued email has waited more than 15 minutes.
								<?php endif; ?>
							</td>
						</tr>
						<?php $dup_emails = array_filter( (array) get_option( 'eemts_duplicate_user_emails', [] ) ); ?>
						<tr>
							<td><strong>Unique User Emails</strong></td>
							<td><span class="eemts-adm-pill <?php echo empty( $dup_emails ) ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-warn'; ?>"><?php echo empty( $dup_emails ) ? 'OK' : 'MERGE NEEDED'; ?></span></td>
							<td>
								<?php if ( empty( $dup_emails ) ) : ?>
									Every portal user has exactly one account row.
								<?php else : ?>
									<?php echo esc_html( sprintf( 'These emails have more than one active account with different roles or areas, so EEMTS did not merge them: %s. In Roles & Users, give each person one account with all of their roles and areas, then select "Verify & Repair Schema / Indexes".', implode( ', ', $dup_emails ) ) ); ?>
								<?php endif; ?>
							</td>
						</tr>
						<tr>
							<td><strong>Log Retention</strong></td>
							<td><span class="eemts-adm-pill eemts-adm-pill-ok">DAILY</span></td>
							<td><?php
								$ret_txt = [];
								foreach ( [ 'audit' => 'Audit log', 'mail' => 'Mail log', 'telemetry' => 'Usage telemetry' ] as $ret_key => $ret_lbl ) {
									$ret_days  = Installer::log_retention_days( $ret_key );
									$ret_txt[] = $ret_lbl . ': ' . ( $ret_days > 0 ? $ret_days . ' days' : 'kept forever' );
								}
								echo esc_html( implode( ' • ', $ret_txt ) . ' • System logs: 30 days' );
							?></td>
						</tr>
						<?php
						$tr_usage = Translator::translation_usage_today();
						$tr_over  = $tr_usage['budget'] > 0 && $tr_usage['count'] >= $tr_usage['budget'];
						$tr_near  = $tr_usage['budget'] > 0 && ! $tr_over && $tr_usage['count'] >= (int) ( $tr_usage['budget'] * 0.8 );
						?>
						<tr>
							<td><strong>Translation Budget</strong></td>
							<td><span class="eemts-adm-pill <?php echo $tr_over ? 'eemts-adm-pill-err' : ( $tr_near ? 'eemts-adm-pill-warn' : 'eemts-adm-pill-ok' ); ?>"><?php echo $tr_over ? 'REACHED' : ( $tr_near ? 'NEAR LIMIT' : 'OK' ); ?></span></td>
							<td><?php
								if ( $tr_usage['budget'] > 0 ) {
									echo esc_html( sprintf( '%s of %s machine-translated strings used today (UTC). Past the budget, text stays in the source language until tomorrow. Change it with the eemts_translate_daily_budget option (0 = unlimited).', number_format_i18n( $tr_usage['count'] ), number_format_i18n( $tr_usage['budget'] ) ) );
								} else {
									echo esc_html( sprintf( '%s strings machine-translated today. No daily budget is set (eemts_translate_daily_budget = 0).', number_format_i18n( $tr_usage['count'] ) ) );
								}
							?></td>
						</tr>
					</tbody>
				</table>
			</div>
		</div>

		<div class="eemts-adm-card">
			<div class="eemts-adm-card-head">
				<div>
					<h3 class="eemts-adm-card-title">All Custom Database Tables (<?php echo esc_html( (string) count( $tables ) ); ?>)</h3>
				</div>
			</div>
			<div class="eemts-adm-table-wrap">
				<table class="eemts-adm-table">
					<thead><tr><th>Table Name</th><th>Status</th><th>Indexes</th><th>Row Count</th></tr></thead>
					<tbody>
						<?php foreach ( $table_meta as $tm ) : ?>
							<tr>
								<td><code><?php echo esc_html( (string) $tm['name'] ); ?></code></td>
								<td><span class="eemts-adm-pill <?php echo $tm['exists'] ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-err'; ?>"><?php echo $tm['exists'] ? 'OK' : 'MISSING'; ?></span></td>
								<td class="eemts-adm-num"><?php echo esc_html( (string) $tm['indexes'] ); ?> keys</td>
								<td class="eemts-adm-num"><?php echo esc_html( number_format_i18n( (int) $tm['count'] ) ); ?> rows</td>
							</tr>
						<?php endforeach; ?>
					</tbody>
				</table>
			</div>
		</div>
		<?php
		$react_on     = ReactScreens::enabled_screens();
		$react_saved  = ReactScreens::has_saved_choice();
		$react_built  = ReactScreens::bundle_available();
		$react_chunks = ReactScreens::chunk_files();
		?>
		<div class="eemts-adm-card">
			<div class="eemts-adm-card-head">
				<div>
					<h3 class="eemts-adm-card-title">Portal Interface (React 19 ES Modules)</h3>
					<p class="eemts-adm-card-sub">All portal screens, overlays, forms, and authentication flows run natively on the code-split React 19 ES-module bundle with on-demand chunk loading and offline PWA precaching.</p>
				</div>
				<span class="eemts-adm-pill <?php echo $react_built ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-err'; ?>"><?php echo $react_built ? esc_html( sprintf( 'Active (%d chunks)', count( $react_chunks ) ) ) : 'Bundle missing'; ?></span>
			</div>
			<?php if ( ! $react_built ) : ?>
				<p><span class="eemts-adm-pill eemts-adm-pill-err">Interface files missing</span> Run <code>npm run build</code> or reinstall the plugin ZIP to restore <code>assets/react/</code>.</p>
			<?php endif; ?>
			<div class="eemts-adm-field" style="margin-bottom:12px;">
				<div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#5f686d;margin-bottom:8px;">Active React Screens &amp; Features</div>
				<div style="display:flex;flex-wrap:wrap;gap:8px;">
					<?php foreach ( ReactScreens::all_ids() as $react_id ) :
						$react_label = ReactScreens::LABELS[ $react_id ] ?? $react_id;
						$is_active   = in_array( $react_id, $react_on, true );
					?>
						<span class="eemts-adm-pill <?php echo $is_active ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-warn'; ?>"><?php echo esc_html( $react_label ); ?></span>
					<?php endforeach; ?>
				</div>
			</div>
			<?php if ( $react_saved ) : ?>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin-top:12px;">
					<input type="hidden" name="action" value="eemts_save_react_screens">
					<?php wp_nonce_field( 'eemts_save_react_screens_nonce' ); ?>
					<p class="eemts-adm-card-sub" style="margin-bottom:10px;">An old per-screen list from before 6.9.1 is still stored in the database. It is ignored (every screen is always on); delete it to tidy up.</p>
					<button type="submit" name="reset_react_default" value="1" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm">Delete Old Screen Setting</button>
				</form>
			<?php endif; ?>
		</div>
		<div class="eemts-adm-card">
			<div class="eemts-adm-card-head">
				<div>
					<h3 class="eemts-adm-card-title">Data Governance, Privacy Compliance &amp; Safe Uninstall</h3>
					<p class="eemts-adm-card-sub">EEMTS integrates natively with WordPress Privacy Policy Guide, Personal Data Export, and Personal Data Erasure tools.</p>
				</div>
			</div>
			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="eemts_save_governance">
				<?php wp_nonce_field( 'eemts_save_governance_nonce' ); ?>
				<div class="eemts-adm-field">
					<label style="display:flex;align-items:flex-start;gap:10px;font-size:13px;cursor:pointer;">
						<input type="checkbox" name="delete_on_uninstall" value="1" <?php checked( (bool) get_option( PrivacyCompliance::OPTION_DELETE_ON_UNINSTALL, false ) ); ?> style="margin-top:3px;">
						<span><strong>Delete all EEMTS database tables and settings if plugin is uninstalled</strong><br><span style="color:#5f686d;font-size:12px;">Keep this <strong>unchecked</strong> (default) to protect global ministry records during updates or troubleshooting.</span></span>
					</label>
				</div>
				<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;">
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm">Save Governance Setting</button>
					<a href="<?php echo esc_url( admin_url( 'export-personal-data.php' ) ); ?>" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">WP Personal Data Export</a>
					<a href="<?php echo esc_url( admin_url( 'erase-personal-data.php' ) ); ?>" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">WP Personal Data Erasure</a>
				</div>
			</form>
		</div>
		<?php
	}
}
