<?php
namespace EEMTS\Admin\Tabs;

use EEMTS\Admin\AdminMenu;
use EEMTS\Logging\SystemLogger;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Renders the "EEMTS System Logs" tab inside WP Admin -> EEMTS.
 */
class LogsTab {

	/**
	 * @param array<string, mixed> $log_stats
	 */
	public static function render( array $log_stats ): void {
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin log filter query parameters.
		$log_level = isset( $_GET['log_level'] ) ? strtoupper( sanitize_text_field( wp_unslash( (string) $_GET['log_level'] ) ) ) : '';
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin log filter query parameters.
		$log_cat   = isset( $_GET['log_cat'] ) ? sanitize_key( wp_unslash( (string) $_GET['log_cat'] ) ) : 'all';
		// phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Read-only WP Admin log filter query parameters.
		$log_q     = isset( $_GET['log_q'] ) ? sanitize_text_field( wp_unslash( (string) $_GET['log_q'] ) ) : '';

		$stats        = $log_stats;
		$log_rows     = SystemLogger::query_logs( [
			'level'    => $log_level,
			'category' => $log_cat,
			'search'   => $log_q,
			'limit'    => 250,
		] );
		$verbose_perf = (bool) get_option( SystemLogger::OPTION_VERBOSE_PERF, 0 );
		$slow_ms      = (int) get_option( SystemLogger::OPTION_SLOW_MS, SystemLogger::DEFAULT_SLOW_MS );
		?>
		<div class="eemts-adm-page-head">
			<div>
				<h2 class="eemts-adm-page-title">EEMTS System Logs</h2>
				<p class="eemts-adm-page-desc">EEMTS-only performance telemetry, errors, cautions, and mail delivery transcripts (auto-pruned after 30 days).</p>
			</div>
			<div style="display:flex;gap:8px;flex-wrap:wrap;">
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
					<input type="hidden" name="action" value="eemts_export_logs">
					<?php wp_nonce_field( 'eemts_export_logs_nonce' ); ?>
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">Export CSV</button>
				</form>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
					<input type="hidden" name="action" value="eemts_prune_logs">
					<?php wp_nonce_field( 'eemts_prune_logs_nonce' ); ?>
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">Prune &gt;30d</button>
				</form>
				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
					<input type="hidden" name="action" value="eemts_clear_logs">
					<?php wp_nonce_field( 'eemts_clear_logs_nonce' ); ?>
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-danger eemts-adm-btn-sm" onclick="return confirm('Clear all EEMTS system logs?');">Clear All</button>
				</form>
			</div>
		</div>

		<div class="eemts-adm-grid-4" style="margin-bottom:20px;">
			<div class="eemts-adm-kpi">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'alert-circle', 'eemts-adm-icon-md' ); ?></div>
				<div class="eemts-adm-kpi-val" style="color:<?php echo $stats['errors24h'] > 0 ? '#c22026' : '#34635c'; ?>;"><?php echo esc_html( (string) $stats['errors24h'] ); ?></div>
				<div class="eemts-adm-kpi-lbl">Errors (Last 24h)</div>
			</div>
			<div class="eemts-adm-kpi">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'alert-triangle', 'eemts-adm-icon-md' ); ?></div>
				<div class="eemts-adm-kpi-val" style="color:<?php echo $stats['cautions24h'] > 0 ? '#231f20' : '#003595'; ?>;"><?php echo esc_html( (string) $stats['cautions24h'] ); ?></div>
				<div class="eemts-adm-kpi-lbl">Cautions (Last 24h)</div>
			</div>
			<div class="eemts-adm-kpi">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'gauge', 'eemts-adm-icon-md' ); ?></div>
				<div class="eemts-adm-kpi-val"><?php echo esc_html( $stats['avgMs24h'] . ' ms' ); ?></div>
				<div class="eemts-adm-kpi-lbl">Avg Speed (Peak <?php echo esc_html( $stats['maxMs24h'] . ' ms' ); ?>)</div>
			</div>
			<div class="eemts-adm-kpi">
				<div class="eemts-adm-kpi-top"><?php AdminMenu::the_icon( 'cpu', 'eemts-adm-icon-md' ); ?></div>
				<div class="eemts-adm-kpi-val"><?php echo esc_html( $stats['peakMemMb'] . ' MB' ); ?></div>
				<div class="eemts-adm-kpi-lbl"><?php echo esc_html( number_format_i18n( (int) $stats['totalRows'] ) ); ?> Total Stored Logs</div>
			</div>
		</div>

		<div class="eemts-adm-card">
			<form method="get" action="<?php echo esc_url( admin_url( 'admin.php' ) ); ?>" class="eemts-adm-input-row" style="margin-bottom:14px;">
				<input type="hidden" name="page" value="eemts-dashboard">
				<input type="hidden" name="tab" value="logs">
				<select name="log_level" aria-label="Filter by log level" class="eemts-adm-select" style="width:140px;">
					<option value="">All Levels</option>
					<option value="ERROR" <?php selected( $log_level, 'ERROR' ); ?>>ERROR</option>
					<option value="CAUTION" <?php selected( $log_level, 'CAUTION' ); ?>>CAUTION</option>
					<option value="PERF" <?php selected( $log_level, 'PERF' ); ?>>PERF</option>
					<option value="INFO" <?php selected( $log_level, 'INFO' ); ?>>INFO</option>
				</select>
				<select name="log_cat" aria-label="Filter by log category" class="eemts-adm-select" style="width:160px;">
					<option value="all">All Categories</option>
					<?php foreach ( [ 'api', 'auth', 'mail', 'translation', 'backup', 'media', 'database', 'frontend', 'system' ] as $cat_opt ) : ?>
						<option value="<?php echo esc_attr( $cat_opt ); ?>" <?php selected( $log_cat, $cat_opt ); ?>><?php echo esc_html( strtoupper( $cat_opt ) ); ?></option>
					<?php endforeach; ?>
				</select>
				<input type="search" name="log_q" aria-label="Search system logs" value="<?php echo esc_attr( $log_q ); ?>" placeholder="Search message, user, route..." class="eemts-adm-input" style="flex:1;min-width:180px;">
				<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary eemts-adm-btn-sm">Filter</button>
				<a href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=logs' ) ); ?>" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">Reset</a>
			</form>

			<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" class="eemts-adm-preset-bar">
				<input type="hidden" name="action" value="eemts_save_log_settings">
				<?php wp_nonce_field( 'eemts_save_log_settings_nonce' ); ?>
				<span style="font-size:12px;font-weight:700;color:#003595;">Telemetry:</span>
				<label style="font-size:12.5px;">Slow Caution (ms): <input type="number" name="slow_ms" value="<?php echo esc_attr( (string) $slow_ms ); ?>" min="100" max="10000" style="width:76px;padding:4px 8px;border-radius:8px;border:1px solid #c7c8ca;"></label>
				<label style="font-size:12.5px;"><input type="checkbox" name="verbose_perf" value="1" <?php checked( $verbose_perf ); ?>> Verbose API Performance Mode</label>
				<button type="submit" class="eemts-adm-btn eemts-adm-btn-soft eemts-adm-btn-sm">Save</button>
			</form>

			<div class="eemts-adm-table-wrap">
				<table class="eemts-adm-table">
					<thead>
						<tr>
							<th>Timestamp</th>
							<th>Level</th>
							<th>Category</th>
							<th>Message &amp; Context</th>
							<th>Speed</th>
							<th>User</th>
						</tr>
					</thead>
					<tbody>
						<?php if ( empty( $log_rows ) ) : ?>
							<tr><td colspan="6" style="text-align:center;color:#5f686d;padding:24px;">No EEMTS log entries match the current filter.</td></tr>
						<?php else : ?>
							<?php foreach ( $log_rows as $lr ) :
								$pill_cls = [
									'ERROR'   => 'eemts-adm-pill-err',
									'CAUTION' => 'eemts-adm-pill-warn',
									'PERF'    => 'eemts-adm-pill-blue',
									'INFO'    => 'eemts-adm-pill-ok',
								][ $lr->level ] ?? 'eemts-adm-pill-neutral';
							?>
								<tr>
									<td style="white-space:nowrap;font-size:12px;color:#5f686d;"><?php echo esc_html( (string) $lr->logged_at ); ?></td>
									<td><span class="eemts-adm-pill <?php echo esc_attr( $pill_cls ); ?>"><?php echo esc_html( (string) $lr->level ); ?></span></td>
									<td><code><?php echo esc_html( (string) $lr->category ); ?></code></td>
									<td>
										<div style="font-weight:600;"><?php echo esc_html( (string) $lr->message ); ?></div>
										<?php if ( ! empty( $lr->context_json ) ) : ?>
											<details style="margin-top:4px;font-size:11.5px;color:#5f686d;">
												<summary style="cursor:pointer;">View Context</summary>
												<pre class="eemts-adm-trace-pre"><?php echo esc_html( (string) $lr->context_json ); ?></pre>
											</details>
										<?php endif; ?>
									</td>
									<td style="white-space:nowrap;font-weight:600;"><?php echo (int) $lr->duration_ms > 0 ? esc_html( $lr->duration_ms . ' ms' ) : '&mdash;'; ?></td>
									<td style="font-size:12px;color:#5f686d;"><?php echo esc_html( (string) ( $lr->user_email ?: 'system' ) ); ?></td>
								</tr>
							<?php endforeach; ?>
						<?php endif; ?>
					</tbody>
				</table>
			</div>
		</div>
		<?php
	}
}
