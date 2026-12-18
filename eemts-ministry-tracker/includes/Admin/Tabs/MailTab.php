<?php
namespace EEMTS\Admin\Tabs;

use EEMTS\Admin\AdminMenu;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Renders the "SMTP Auth & Mail Transport" tab inside WP Admin -> EEMTS.
 */
class MailTab {

	/**
	 * @param array<string, mixed> $mail_cfg
	 */
	public static function render( array $mail_cfg, bool $smtp_ready ): void {
		global $wpdb;
		$ml_table  = $wpdb->prefix . 'eemts_mail_logs';
		$mail_logs = ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $ml_table ) ) === $ml_table )
			? ( $wpdb->get_results( "SELECT id, template_key, recipient_email, subject, transport, status, error_message, duration_ms, attempts, created_at FROM {$wpdb->prefix}eemts_mail_logs ORDER BY id DESC LIMIT 25" ) ?: [] )
			: [];
		?>
		<!-- DEDICATED SMTP AUTHENTICATION & TRANSPORT TAB -->
		<div class="eemts-adm-page-head">
			<div>
				<h2 class="eemts-adm-page-title">SMTP Auth &amp; Mail Transport</h2>
				<p class="eemts-adm-page-desc">Configure EEMTS's authenticated SMTP server, automatic failover node, and live connection diagnostics. <a href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=templates' ) ); ?>" style="color:#003595;font-weight:600;text-decoration:none;">Customize Email Templates &rarr;</a></p>
			</div>
			<span class="eemts-adm-pill <?php echo $smtp_ready ? 'eemts-adm-pill-ok' : 'eemts-adm-pill-warn'; ?>">
				<?php echo $smtp_ready ? 'Authenticated SMTP Active' : 'Default PHP mail() Active'; ?>
			</span>
		</div>

		<div class="eemts-adm-grid-mail">
			<!-- Left: SMTP Configuration Card -->
			<div class="eemts-adm-card">
				<div class="eemts-adm-card-head">
					<div>
						<h3 class="eemts-adm-card-title">SMTP Server &amp; Sender Settings</h3>
						<p class="eemts-adm-card-sub">Credentials are encrypted at rest with AES-256-CBC and apply strictly to EEMTS emails.</p>
					</div>
				</div>

				<div class="eemts-adm-preset-bar">
					<span style="font-size:12px;font-weight:700;color:#5f686d;margin-right:4px;">Quick Presets:</span>
					<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm eemts-smtp-preset" data-host="smtp.gmail.com" data-port="587" data-enc="tls">Gmail / Workspace</button>
					<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm eemts-smtp-preset" data-host="smtp.office365.com" data-port="587" data-enc="tls">Microsoft 365</button>
					<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm eemts-smtp-preset" data-host="smtp-relay.brevo.com" data-port="587" data-enc="tls">Brevo</button>
					<button type="button" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm eemts-smtp-preset" data-host="mail.<?php echo esc_attr( wp_parse_url( home_url(), PHP_URL_HOST ) ?: 'yourdomain.org' ); ?>" data-port="465" data-enc="ssl">cPanel Mail</button>
				</div>

				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
					<input type="hidden" name="action" value="eemts_save_mail">
					<?php wp_nonce_field( 'eemts_save_mail_nonce' ); ?>

					<div class="eemts-adm-field">
						<label class="eemts-adm-label" for="eemts_mail_transport">Transport Mode</label>
						<select name="mail_transport" id="eemts_mail_transport" class="eemts-adm-select">
							<option value="wp_default" <?php selected( $mail_cfg['transport'], 'wp_default' ); ?>>WordPress Default Mailer (wp_mail)</option>
							<option value="smtp" <?php selected( $mail_cfg['transport'], 'smtp' ); ?>>Built-In Authenticated SMTP (Recommended)</option>
						</select>
					</div>

					<div class="eemts-adm-grid-3" style="gap:10px;margin-bottom:14px;">
						<div>
							<label for="eemts_smtp_host" class="eemts-adm-label">SMTP Host</label>
							<input type="text" id="eemts_smtp_host" name="smtp_host" class="eemts-adm-input" value="<?php echo esc_attr( $mail_cfg['host'] ); ?>" placeholder="smtp.gmail.com">
						</div>
						<div>
							<label for="eemts_smtp_port" class="eemts-adm-label">Port</label>
							<input type="number" id="eemts_smtp_port" name="smtp_port" class="eemts-adm-input" value="<?php echo esc_attr( (string) $mail_cfg['port'] ); ?>" placeholder="587">
						</div>
						<div>
							<label for="eemts_smtp_enc" class="eemts-adm-label">Encryption</label>
							<select id="eemts_smtp_enc" name="smtp_encryption" class="eemts-adm-select">
								<option value="tls" <?php selected( $mail_cfg['encryption'], 'tls' ); ?>>STARTTLS (587)</option>
								<option value="ssl" <?php selected( $mail_cfg['encryption'], 'ssl' ); ?>>SSL/TLS (465)</option>
								<option value="none" <?php selected( $mail_cfg['encryption'], 'none' ); ?>>None (25)</option>
							</select>
						</div>
					</div>

					<div class="eemts-adm-grid-2" style="gap:10px;margin-bottom:14px;">
						<div>
							<label for="eemts-adm-f-smtp_username" class="eemts-adm-label">SMTP Username</label>
							<input id="eemts-adm-f-smtp_username" type="text" name="smtp_username" class="eemts-adm-input" value="<?php echo esc_attr( $mail_cfg['username'] ); ?>" autocomplete="off">
						</div>
						<div>
							<label for="eemts-adm-f-smtp_password" class="eemts-adm-label">SMTP Password / App Password</label>
							<input id="eemts-adm-f-smtp_password" type="password" name="smtp_password" class="eemts-adm-input" value="" placeholder="<?php echo ! empty( $mail_cfg['password'] ) ? '•••••••••••• (Stored Encrypted — leave blank to keep)' : 'Enter SMTP password'; ?>" autocomplete="new-password">
						</div>
					</div>

					<div class="eemts-adm-grid-3" style="gap:10px;margin-bottom:12px;">
						<div>
							<label for="eemts-adm-f-mail_from_name" class="eemts-adm-label">From Name</label>
							<input id="eemts-adm-f-mail_from_name" type="text" name="mail_from_name" class="eemts-adm-input" value="<?php echo esc_attr( $mail_cfg['from_name'] ); ?>">
						</div>
						<div>
							<label for="eemts-adm-f-mail_from_email" class="eemts-adm-label">From Email</label>
							<input id="eemts-adm-f-mail_from_email" type="email" name="mail_from_email" class="eemts-adm-input" value="<?php echo esc_attr( $mail_cfg['from_email'] ); ?>">
						</div>
						<div>
							<label for="eemts-adm-f-mail_reply_to" class="eemts-adm-label">Reply-To Email</label>
							<input id="eemts-adm-f-mail_reply_to" type="email" name="mail_reply_to" class="eemts-adm-input" value="<?php echo esc_attr( $mail_cfg['reply_to'] ); ?>" placeholder="communications@eeworks.org">
						</div>
					</div>

					<div style="margin:14px 0;padding:12px 14px;background:#f7f9fa;border:1px solid #e4e8ec;border-radius:12px;">
						<div style="font-size:12px;font-weight:700;color:#231f20;margin-bottom:8px;">High-Availability Failover &amp; Async Queue (Optional)</div>
						<div class="eemts-adm-grid-3" style="gap:8px;margin-bottom:8px;">
							<div>
								<label for="eemts-adm-f-failover_host" class="eemts-adm-label">Backup SMTP Host</label>
								<input id="eemts-adm-f-failover_host" type="text" name="failover_host" class="eemts-adm-input" value="<?php echo esc_attr( $mail_cfg['failover_host'] ); ?>" placeholder="smtp-relay.brevo.com">
							</div>
							<div>
								<label for="eemts-adm-f-failover_port" class="eemts-adm-label">Backup Port</label>
								<input id="eemts-adm-f-failover_port" type="number" name="failover_port" class="eemts-adm-input" value="<?php echo esc_attr( (string) $mail_cfg['failover_port'] ); ?>">
							</div>
							<div>
								<label for="eemts-adm-f-failover_enc" class="eemts-adm-label">Backup Encryption</label>
								<select id="eemts-adm-f-failover_enc" name="failover_enc" class="eemts-adm-select">
									<option value="tls" <?php selected( $mail_cfg['failover_enc'], 'tls' ); ?>>STARTTLS</option>
									<option value="ssl" <?php selected( $mail_cfg['failover_enc'], 'ssl' ); ?>>SSL/TLS</option>
									<option value="none" <?php selected( $mail_cfg['failover_enc'], 'none' ); ?>>None</option>
								</select>
							</div>
						</div>
						<div class="eemts-adm-grid-2" style="gap:8px;margin-bottom:8px;">
							<div>
								<label for="eemts-adm-f-failover_user" class="eemts-adm-label">Backup Username</label>
								<input id="eemts-adm-f-failover_user" type="text" name="failover_user" class="eemts-adm-input" value="<?php echo esc_attr( $mail_cfg['failover_user'] ); ?>">
							</div>
							<div>
								<label for="eemts-adm-f-failover_pass" class="eemts-adm-label">Backup Password</label>
								<input id="eemts-adm-f-failover_pass" type="password" name="failover_pass" class="eemts-adm-input" value="" placeholder="<?php echo ! empty( $mail_cfg['failover_pass'] ) ? '•••••••••••• (Encrypted — leave blank to keep)' : 'Optional'; ?>" autocomplete="new-password">
							</div>
						</div>
						<label style="display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:600;color:#231f20;cursor:pointer;">
							<input type="checkbox" name="async_queue" value="1" <?php checked( ! empty( $mail_cfg['async_queue'] ) ); ?>>
							<span>Queue non-urgent digests &amp; operational notifications in background WP-Cron (Welcome Setup &amp; PIN Reset emails always send immediately)</span>
						</label>
					</div>

					<p class="eemts-adm-help" style="margin-bottom:16px;">For Google Workspace / Gmail, generate a 16-character App Password at <strong>myaccount.google.com/apppasswords</strong>. You can also define <code>EEMTS_SMTP_PASSWORD</code> in <code>wp-config.php</code>.</p>
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary">Save SMTP Auth Settings</button>
				</form>
			</div>

			<!-- Right: Live SMTP Transport Test Card -->
			<div class="eemts-adm-card">
				<div class="eemts-adm-card-head">
					<div>
						<h3 class="eemts-adm-card-title">Test SMTP Delivery &amp; Socket</h3>
						<p class="eemts-adm-card-sub">Send a live Welcome Setup test email and inspect the real-time SMTP server transcript.</p>
					</div>
				</div>

				<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
					<input type="hidden" name="action" value="eemts_test_mail">
					<input type="hidden" name="return_tab" value="mail">
					<input type="hidden" name="template_key" value="welcome">
					<?php wp_nonce_field( 'eemts_test_mail_nonce' ); ?>
					<div class="eemts-adm-field">
						<label for="eemts-adm-f-test_email" class="eemts-adm-label">Recipient Test Email *</label>
						<input id="eemts-adm-f-test_email" type="email" name="test_email" class="eemts-adm-input" value="<?php echo esc_attr( (string) get_option( 'admin_email', '' ) ); ?>" required>
					</div>
					<button type="submit" class="eemts-adm-btn eemts-adm-btn-primary" style="width:100%;">
						<?php AdminMenu::the_icon( 'send', 'eemts-adm-icon-xs' ); ?>
						<span>Send Live Test Welcome Email</span>
					</button>
				</form>

				<div style="margin-top:18px;padding:14px;background:#f7f9fa;border:1px solid #e4e8ec;border-radius:14px;font-size:12.5px;color:#5f686d;line-height:1.55;">
					<div style="font-weight:700;color:#231f20;margin-bottom:4px;">Active Transport Summary</div>
					<?php if ( $smtp_ready ) : ?>
						<div>Host: <code><?php echo esc_html( $mail_cfg['host'] . ':' . $mail_cfg['port'] . ' (' . strtoupper( $mail_cfg['encryption'] ) . ')' ); ?></code></div>
						<div>Sender: <code><?php echo esc_html( (string) $mail_cfg['from_email'] ); ?></code></div>
					<?php else : ?>
						<div>Currently using default WordPress <code>wp_mail()</code>. Switch to Built-In SMTP for reliable Primary inbox placement.</div>
					<?php endif; ?>
					<div style="margin-top:10px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
						<a href="<?php echo esc_url( admin_url( 'admin.php?page=eemts-dashboard&tab=logs&log_cat=mail' ) ); ?>" style="color:#003595;font-weight:600;text-decoration:none;">Open Mail Telemetry in System Logs &rarr;</a>
						<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
							<input type="hidden" name="action" value="eemts_probe_smtp">
							<?php wp_nonce_field( 'eemts_probe_smtp_nonce' ); ?>
							<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">Test SMTP Socket &amp; EHLO</button>
						</form>
					</div>
				</div>
			</div>
		</div>

		<!-- Mail Outbox & Delivery Log -->
		<div class="eemts-adm-card" style="margin-top:20px;">
			<div class="eemts-adm-card-head">
				<div>
					<h3 class="eemts-adm-card-title">Mail Outbox &amp; Delivery Log (Latest 25)</h3>
					<p class="eemts-adm-card-sub">Track every outbound welcome setup, PIN reset, logistics, governance, and digest email with automatic backoff status and single-step retry.</p>
				</div>
			</div>
			<div class="eemts-adm-table-wrap">
				<table class="eemts-adm-table">
					<thead>
						<tr>
							<th>Sent (Local / Server)</th>
							<th>Template</th>
							<th>Recipient</th>
							<th>Subject</th>
							<th>Status</th>
							<th>Action</th>
						</tr>
					</thead>
					<tbody>
						<?php if ( empty( $mail_logs ) ) : ?>
							<tr><td colspan="6" style="text-align:center;color:#5f686d;padding:20px;">No outbound emails logged yet. Send a test email above to verify delivery.</td></tr>
						<?php else : ?>
							<?php foreach ( $mail_logs as $ml ) : ?>
								<tr>
									<td style="white-space:nowrap;font-size:12px;"><?php echo esc_html( (string) $ml->created_at ); ?></td>
									<td><span class="eemts-adm-pill eemts-adm-pill-neutral"><?php echo esc_html( (string) $ml->template_key ); ?></span></td>
									<td style="font-size:12.5px;"><?php echo esc_html( (string) $ml->recipient_email ); ?></td>
									<td style="font-size:12.5px;"><?php echo esc_html( (string) $ml->subject ); ?><?php if ( ! empty( $ml->error_message ) ) : ?><div style="color:#c22026;font-size:11px;margin-top:2px;"><?php echo esc_html( (string) $ml->error_message ); ?></div><?php endif; ?></td>
									<td>
										<span class="eemts-adm-pill <?php echo 'sent' === $ml->status ? 'eemts-adm-pill-ok' : ( in_array( $ml->status, [ 'queued', 'retrying' ], true ) ? 'eemts-adm-pill-warn' : 'eemts-adm-pill-err' ); ?>">
											<?php echo 'sent' === $ml->status ? 'Delivered (' . (int) $ml->duration_ms . 'ms)' : esc_html( ucfirst( (string) $ml->status ) . ' (Attempt ' . (int) ( $ml->attempts ?? 1 ) . ')' ); ?>
										</span>
									</td>
									<td>
										<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" style="margin:0;">
											<input type="hidden" name="action" value="eemts_retry_mail">
											<input type="hidden" name="mail_log_id" value="<?php echo esc_attr( (string) (int) $ml->id ); ?>">
											<?php wp_nonce_field( 'eemts_retry_mail_nonce' ); ?>
											<button type="submit" class="eemts-adm-btn eemts-adm-btn-outline eemts-adm-btn-sm">Retry</button>
										</form>
									</td>
								</tr>
							<?php endforeach; ?>
						<?php endif; ?>
					</tbody>
				</table>
			</div>
		</div>

		<script>
		jQuery(function($){
			$(document).on('click', '.eemts-smtp-preset', function(){
				$('#eemts_mail_transport').val('smtp');
				$('#eemts_smtp_host').val($(this).data('host'));
				$('#eemts_smtp_port').val($(this).data('port'));
				$('#eemts_smtp_enc').val($(this).data('enc'));
			});
		});
		</script>
		<?php
	}
}
