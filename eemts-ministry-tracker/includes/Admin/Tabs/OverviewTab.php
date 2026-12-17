<?php
namespace EEMTS\Admin\Tabs;

use EEMTS\Admin\AdminMenu;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Renders the "Admin Dashboard" overview tab inside WP Admin -> EEMTS.
 */
class OverviewTab {

	/**
	 * @param array<int, object>       $programs
	 * @param array<int, array<string, mixed>> $roles
	 * @param array<int, object>       $users
	 * @param array<int, array<string, mixed>> $flat_regions
	 * @param array<int, array<string, mixed>> $flat_nations
	 * @param array<string, mixed>     $log_stats
	 * @param array<string, mixed>     $mail_cfg
	 */
	public static function render(
		array $programs,
		array $roles,
		array $users,
		array $flat_regions,
		array $flat_nations,
		array $log_stats,
		array $mail_cfg,
		bool $smtp_ready
	): void {
		global $wpdb;
		$active_progs = count( array_filter( $programs, static fn( $p ): bool => ! empty( $p->is_active ) ) );
		$cache_count  = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$wpdb->prefix}eemts_translation_cache" );
		$ws_total     = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$wpdb->prefix}eemts_workshops" );
		$impl_total   = (int) $wpdb->get_var( "SELECT COUNT(*) FROM {$wpdb->prefix}eemts_implementations" );
		?>
		<div class="eemts-adm-page-head">
			<div>
				<h2 class="eemts-adm-page-title">Admin Dashboard</h2>
				<p class="eemts-adm-page-desc">Manage global Evangelism Explosion branding, programs, 4-tier geography, user roles, SMTP authentication, and system telemetry.</p>
			</div>
		</div>

		<div class="eemts-adm-grid-4" style="margin-bottom:20px;">
			<a class="eemts-adm-kpi" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=users' ) ); ?>">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'users', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-blue"><?php echo esc_html( count( $roles ) . ' Roles' ); ?></span></div>
				<div class="eemts-adm-kpi-val"><?php echo esc_html( number_format_i18n( count( $users ) ) ); ?></div>
				<div class="eemts-adm-kpi-lbl">Authorized Leaders</div>
			</a>
			<a class="eemts-adm-kpi" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=programs' ) ); ?>">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'book-open', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-ok">Active</span></div>
				<div class="eemts-adm-kpi-val"><?php echo esc_html( (string) $active_progs ); ?></div>
				<div class="eemts-adm-kpi-lbl">EE Training Programs</div>
			</a>
			<a class="eemts-adm-kpi" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=geography' ) ); ?>">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'globe', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill eemts-adm-pill-neutral"><?php echo esc_html( count( $flat_regions ) . ' Regions' ); ?></span></div>
				<div class="eemts-adm-kpi-val"><?php echo esc_html( (string) count( $flat_nations ) ); ?></div>
				<div class="eemts-adm-kpi-lbl">Configured Nations</div>
			</a>
			<a class="eemts-adm-kpi" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=logs' ) ); ?>">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'activity', 'eemts-adm-icon-md' ); ?><span class="eemts-adm-pill <?php echo (int) $log_stats['errors24h'] > 0 ? 'eemts-adm-pill-err' : 'eemts-adm-pill-ok'; ?>"><?php echo (int) $log_stats['errors24h'] > 0 ? esc_html( $log_stats['errors24h'] . ' Errors' ) : 'Healthy'; ?></span></div>
				<div class="eemts-adm-kpi-val"><?php echo esc_html( ( $log_stats['avgMs24h'] ?? 0 ) . ' ms' ); ?></div>
				<div class="eemts-adm-kpi-lbl">Avg EEMTS API Speed (24h)</div>
			</a>
		</div>

		<div class="eemts-adm-card">
			<div class="eemts-adm-card-head">
				<div>
					<h3 class="eemts-adm-card-title">Quick Configuration</h3>
					<p class="eemts-adm-card-sub">Jump directly to any EEMTS configuration module. Currently tracking <strong><?php echo esc_html( number_format_i18n( $ws_total ) ); ?></strong> workshops, <strong><?php echo esc_html( number_format_i18n( $impl_total ) ); ?></strong> implementations, and <strong><?php echo esc_html( number_format_i18n( $cache_count ) ); ?></strong> cached translations.</p>
				</div>
			</div>
			<div class="eemts-adm-grid-3">
				<a class="eemts-adm-qtile" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=mail' ) ); ?>">
					<div>
						<h4 class="eemts-adm-qtile-title">SMTP Auth &amp; Transport</h4>
						<p class="eemts-adm-qtile-sub"><?php echo $smtp_ready ? 'Authenticated SMTP active (' . esc_html( (string) $mail_cfg['host'] ) . '). Run socket &amp; delivery probes.' : 'Configure authenticated SMTP so Welcome Setup &amp; system emails land in Primary inbox.'; ?></p>
					</div>
					<span class="eemts-adm-arrow-circle"><?php AdminMenu::the_icon( 'arrow-up-right', 'eemts-adm-icon-xs' ); ?></span>
				</a>
				<a class="eemts-adm-qtile" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=templates' ) ); ?>">
					<div>
						<h4 class="eemts-adm-qtile-title">Email Templates (10)</h4>
						<p class="eemts-adm-qtile-sub">Customize Welcome Setup, PIN Reset, Logistics, Governance &amp; Digest emails with Light/Dark preview.</p>
					</div>
					<span class="eemts-adm-arrow-circle"><?php AdminMenu::the_icon( 'arrow-up-right', 'eemts-adm-icon-xs' ); ?></span>
				</a>
				<a class="eemts-adm-qtile" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=backup' ) ); ?>">
					<div>
						<h4 class="eemts-adm-qtile-title">Cloud Backup &amp; Drive</h4>
						<p class="eemts-adm-qtile-sub">Connect &amp; deduplicate your active Google Drive story archive for zero-duplicate mirroring.</p>
					</div>
					<span class="eemts-adm-arrow-circle"><?php AdminMenu::the_icon( 'arrow-up-right', 'eemts-adm-icon-xs' ); ?></span>
				</a>
				<a class="eemts-adm-qtile" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=branding' ) ); ?>">
					<div>
						<h4 class="eemts-adm-qtile-title">Branding &amp; Logos</h4>
						<p class="eemts-adm-qtile-sub">Upload your ministry color logo, navbar logo, and browser favicon.</p>
					</div>
					<span class="eemts-adm-arrow-circle"><?php AdminMenu::the_icon( 'arrow-up-right', 'eemts-adm-icon-xs' ); ?></span>
				</a>
				<a class="eemts-adm-qtile" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=geography' ) ); ?>">
					<div>
						<h4 class="eemts-adm-qtile-title">4-Tier Geography</h4>
						<p class="eemts-adm-qtile-sub">Organize Continents, Regions, and World Nations with National Directors.</p>
					</div>
					<span class="eemts-adm-arrow-circle"><?php AdminMenu::the_icon( 'arrow-up-right', 'eemts-adm-icon-xs' ); ?></span>
				</a>
				<a class="eemts-adm-qtile" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=users' ) ); ?>">
					<div>
						<h4 class="eemts-adm-qtile-title">Roles &amp; Multi-Role Access</h4>
						<p class="eemts-adm-qtile-sub">Grant multi-role access across nations, regions, continents, and programs.</p>
					</div>
					<span class="eemts-adm-arrow-circle"><?php AdminMenu::the_icon( 'arrow-up-right', 'eemts-adm-icon-xs' ); ?></span>
				</a>
				<a class="eemts-adm-qtile" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=inventory' ) ); ?>">
					<div>
						<h4 class="eemts-adm-qtile-title">Program Stock &amp; Restocks</h4>
						<p class="eemts-adm-qtile-sub">Audit national book balances and process Hope for Kids restock requests.</p>
					</div>
					<span class="eemts-adm-arrow-circle"><?php AdminMenu::the_icon( 'arrow-up-right', 'eemts-adm-icon-xs' ); ?></span>
				</a>
				<a class="eemts-adm-qtile" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=translation' ) ); ?>">
					<div>
						<h4 class="eemts-adm-qtile-title">Translation &amp; EE Glossary</h4>
						<p class="eemts-adm-qtile-sub">Configure Google AI Studio &amp; Azure AI Translator with automatic failover and the 96-term EEI glossary.</p>
					</div>
					<span class="eemts-adm-arrow-circle"><?php AdminMenu::the_icon( 'arrow-up-right', 'eemts-adm-icon-xs' ); ?></span>
				</a>
				<a class="eemts-adm-qtile" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=analytics' ) ); ?>">
					<div>
						<h4 class="eemts-adm-qtile-title">System Analytics</h4>
						<p class="eemts-adm-qtile-sub">Track active leaders, geo-location access, device/OS/browser mix, and PWA installs.</p>
					</div>
					<span class="eemts-adm-arrow-circle"><?php AdminMenu::the_icon( 'arrow-up-right', 'eemts-adm-icon-xs' ); ?></span>
				</a>
				<a class="eemts-adm-qtile" href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=diagnostics' ) ); ?>">
					<div>
						<h4 class="eemts-adm-qtile-title">System Health</h4>
						<p class="eemts-adm-qtile-sub">Verify all 34 MySQL tables, Portal page, OpenSSL, and Fileinfo security.</p>
					</div>
					<span class="eemts-adm-arrow-circle"><?php AdminMenu::the_icon( 'arrow-up-right', 'eemts-adm-icon-xs' ); ?></span>
				</a>
			</div>
		</div>
		<?php
	}
}
