<?php
namespace EEMTS\Admin\Tabs;

use EEMTS\Admin\AdminMenu;
use EEMTS\Storage\DriveBackupWorker;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Renders the "Cloud Backup & Active Google Drive Archive" tab inside WP Admin -> EEMTS.
 */
class BackupTab {

	public static function render( string $sa_placeholder ): void {
		$bk_stats = DriveBackupWorker::get_backup_status_summary();
		?>
		<div class="eemts-adm-page-head" style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
			<div>
				<h2 class="eemts-adm-page-title">Cloud Backup &amp; Active Google Drive Archive</h2>
				<p class="eemts-adm-page-desc">Connected bidirectionally to your active Google Drive story archive so retrieved folders, locations, and media files are reused without duplication.</p>
			</div>
			<span class="eemts-adm-pill <?php echo $bk_stats['connected'] ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-warn'; ?>">
				<?php echo $bk_stats['connected'] ? 'Connected to Active Drive' : 'Service Account Needed'; ?>
			</span>
		</div>

		<div class="eemts-adm-grid-4" style="margin-bottom:20px;">
			<div class="eemts-adm-kpi">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'folder-check', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-blue">Deduplicated</span></div>
				<div class="eemts-adm-kpi-val"><?php echo esc_html( number_format_i18n( $bk_stats['linkedStories'] ) ); ?></div>
				<div class="eemts-adm-kpi-lbl">Linked Drive Story Folders</div>
			</div>
			<div class="eemts-adm-kpi">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'image', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-ok">Synced</span></div>
				<div class="eemts-adm-kpi-val"><?php echo esc_html( number_format_i18n( $bk_stats['syncedMedia'] ) ); ?></div>
				<div class="eemts-adm-kpi-lbl">Mirrored Photos &amp; Videos</div>
			</div>
			<div class="eemts-adm-kpi">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'clock', 'eemts-adm-icon-md' ); ?></div>
				<div class="eemts-adm-kpi-val"><?php echo esc_html( number_format_i18n( $bk_stats['pendingMedia'] ) ); ?></div>
				<div class="eemts-adm-kpi-lbl">Pending Local Media</div>
			</div>
			<div class="eemts-adm-kpi">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'hard-drive', 'eemts-adm-icon-md' ); ?></div>
				<div class="eemts-adm-kpi-val" style="font-size:0.95rem;word-break:break-all;"><?php echo esc_html( $bk_stats['masterFolderId'] ?: 'Not Set' ); ?></div>
				<div class="eemts-adm-kpi-lbl">Connected Master Folder ID</div>
			</div>
		</div>

		<div class="eemts-adm-card">
			<div class="eemts-adm-card-head" style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;">
				<div>
					<h3 class="eemts-adm-card-title">Google Drive Archive Connection &amp; Deduplication Controls</h3>
					<p class="eemts-adm-card-sub">
						<?php if ( '' !== $bk_stats['serviceEmail'] ) : ?>
							Service Account: <code><?php echo esc_html( $bk_stats['serviceEmail'] ); ?></code> (share your Master Drive Folder with Editor access).
						<?php else : ?>
							Paste your Google Service Account JSON below to enable bidirectional zero-duplicate mirroring.
						<?php endif; ?>
					</p>
				</div>
				<div style="display:flex;gap:8px;flex-wrap:wrap;">
					<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
						<input type="hidden" name="action" value="eemts_drive_test_hierarchy">
						<?php wp_nonce_field( 'eemts_drive_test_hierarchy_nonce' ); ?>
						<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">
							<?php AdminMenu::the_icon( 'shield-check', 'eemts-adm-icon-xs' ); ?>
							<span>Verify Drive Connection &amp; Hierarchy</span>
						</button>
					</form>
					<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
						<input type="hidden" name="action" value="eemts_drive_backfill_authors">
						<?php wp_nonce_field( 'eemts_drive_backfill_authors_nonce' ); ?>
						<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">
							<?php AdminMenu::the_icon( 'user-check', 'eemts-adm-icon-xs' ); ?>
							<span>Map Story Authors from Text Files</span>
						</button>
					</form>
					<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
						<input type="hidden" name="action" value="eemts_drive_discover">
						<?php wp_nonce_field( 'eemts_drive_discover_nonce' ); ?>
						<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">
							<?php AdminMenu::the_icon( 'link', 'eemts-adm-icon-xs' ); ?>
							<span>Connect &amp; Deduplicate Existing Archive</span>
						</button>
					</form>
					<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
						<input type="hidden" name="action" value="eemts_drive_sync_now">
						<?php wp_nonce_field( 'eemts_drive_sync_now_nonce' ); ?>
						<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm">
							<?php AdminMenu::the_icon( 'refresh-cw', 'eemts-adm-icon-xs' ); ?>
							<span>Sync Pending Stories Now</span>
						</button>
					</form>
				</div>
			</div>

			<div style="background:#f8fafd;border:1px solid #e4e8ec;border-radius:12px;padding:12px 14px;margin-bottom:16px;font-size:12.5px;">
				<div style="font-weight:700;color:#003595;margin-bottom:4px;">Universal Google Drive Story Storage Hierarchy (Active)</div>
				<code>Master Folder &rarr; Continent &rarr; Region (where applicable) &rarr; Nation &rarr; Training Program &rarr; {EVENT_CODE} - {YYYY-MM-DD}</code>
			</div>

			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
				<input type="hidden" name="action" value="eemts_save_drive">
				<?php wp_nonce_field( 'eemts_save_drive_nonce' ); ?>

				<div class="eemts-adm-field">
					<label style="display:flex;align-items:center;gap:8px;font-size:13.5px;font-weight:600;cursor:pointer;">
						<input type="checkbox" name="drive_enabled" value="1" <?php checked( $bk_stats['enabled'] ); ?>>
						<span>Enable background Google Drive mirroring (reuses existing story &amp; event folders without duplicating locations)</span>
					</label>
				</div>

				<div class="eemts-adm-field">
					<label for="eemts-adm-f-master_folder_id" class="eemts-adm-label">Master Google Drive Folder ID (Active Story Archive)</label>
					<input id="eemts-adm-f-master_folder_id" type="text" name="master_folder_id" class="eemts-adm-input" value="<?php echo esc_attr( $bk_stats['masterFolderId'] ); ?>">
				</div>

				<div class="eemts-adm-field">
					<label for="eemts-adm-f-service_json" class="eemts-adm-label">Google Service Account JSON</label>
					<textarea id="eemts-adm-f-service_json" name="service_json" rows="6" class="eemts-adm-textarea is-code" placeholder="<?php echo esc_attr( $sa_placeholder ); ?>"></textarea>
					<label style="display:block;margin-top:6px;font-size:12.5px;"><input type="checkbox" name="service_json_clear" value="1"> Clear saved value</label>
					<p class="eemts-adm-help">Encrypted at rest (AES-256-CBC). Optionally set <code>EEMTS_DRIVE_SERVICE_JSON</code> in <code>wp-config.php</code>.</p>
				</div>

				<div style="margin-top:18px;">
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary">Save Cloud Backup Settings</button>
				</div>
			</form>
		</div>
		<?php
	}
}
