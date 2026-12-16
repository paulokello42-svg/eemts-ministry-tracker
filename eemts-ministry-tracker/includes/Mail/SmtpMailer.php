<?php
namespace EEMTS\Mail;

use EEMTS\Logging\SystemLogger;
use EEMTS\Security\Crypto;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class SmtpMailer {

	public const OPTION_TRANSPORT       = 'eemts_mail_transport';   // smtp | wp_default
	public const OPTION_SMTP_HOST       = 'eemts_smtp_host';
	public const OPTION_SMTP_PORT       = 'eemts_smtp_port';
	public const OPTION_SMTP_ENC        = 'eemts_smtp_encryption';  // tls | ssl | none
	public const OPTION_SMTP_USER       = 'eemts_smtp_username';
	public const OPTION_SMTP_PASS       = 'eemts_smtp_password';
	public const OPTION_FROM_NAME       = 'eemts_mail_from_name';
	public const OPTION_FROM_EMAIL      = 'eemts_mail_from_email';
	public const OPTION_REPLY_TO        = 'eemts_mail_reply_to';

	// High-Level Enterprise Failover & Queue Options
	public const OPTION_FAILOVER_HOST   = 'eemts_smtp_failover_host';
	public const OPTION_FAILOVER_PORT   = 'eemts_smtp_failover_port';
	public const OPTION_FAILOVER_ENC    = 'eemts_smtp_failover_enc';
	public const OPTION_FAILOVER_USER   = 'eemts_smtp_failover_user';
	public const OPTION_FAILOVER_PASS   = 'eemts_smtp_failover_pass';
	public const OPTION_ASYNC_QUEUE     = 'eemts_mail_async_queue';

	private const MAX_RETRY_ATTEMPTS    = 3;

	/**
	 * Registers 5-minute WP-Cron schedule and background mail queue worker.
	 */
	public static function init(): void {
		add_filter( 'cron_schedules', static function ( array $schedules ): array {
			if ( ! isset( $schedules['eemts_five_minutes'] ) ) {
				$schedules['eemts_five_minutes'] = [
					'interval' => 300,
					'display'  => 'Every 5 Minutes (EEMTS Mail Queue)',
				];
			}
			return $schedules;
		} );
		add_action( 'eemts_process_mail_queue', [ __CLASS__, 'process_queue' ] );
		if ( ! wp_next_scheduled( 'eemts_process_mail_queue' ) ) {
			wp_schedule_event( time() + 120, 'eemts_five_minutes', 'eemts_process_mail_queue' );
		}
	}

	/**
	 * Returns Primary + Secondary Failover mail settings (with decrypted secrets).
	 *
	 * @return array<string, mixed>
	 */
	public static function get_settings(): array {
		$transport  = (string) get_option( self::OPTION_TRANSPORT, 'wp_default' );
		$host       = trim( (string) get_option( self::OPTION_SMTP_HOST, '' ) );
		$port       = (int) get_option( self::OPTION_SMTP_PORT, 587 );
		$enc        = (string) get_option( self::OPTION_SMTP_ENC, 'tls' );
		$user       = trim( (string) get_option( self::OPTION_SMTP_USER, '' ) );
		$pass       = Crypto::get_secret_option( self::OPTION_SMTP_PASS, 'EEMTS_SMTP_PASSWORD' );
		$from_name  = trim( (string) get_option( self::OPTION_FROM_NAME, '' ) ) ?: 'EE Ministry Tracking System';
		$from_email = trim( (string) get_option( self::OPTION_FROM_EMAIL, '' ) );
		$reply_to   = trim( (string) get_option( self::OPTION_REPLY_TO, '' ) );

		if ( ! is_email( $from_email ) ) {
			if ( is_email( $user ) ) {
				$from_email = $user;
			} else {
				$admin_email = (string) get_option( 'admin_email', '' );
				$from_email  = is_email( $admin_email ) ? $admin_email : '';
			}
		}
		if ( ! is_email( $reply_to ) ) {
			$reply_to = $from_email;
		}

		$fo_host = trim( (string) get_option( self::OPTION_FAILOVER_HOST, '' ) );
		$fo_port = (int) get_option( self::OPTION_FAILOVER_PORT, 587 );
		$fo_enc  = (string) get_option( self::OPTION_FAILOVER_ENC, 'tls' );
		$fo_user = trim( (string) get_option( self::OPTION_FAILOVER_USER, '' ) );
		$fo_pass = Crypto::get_secret_option( self::OPTION_FAILOVER_PASS, 'EEMTS_SMTP_FAILOVER_PASSWORD' );

		return [
			'transport'     => in_array( $transport, [ 'smtp', 'wp_default' ], true ) ? $transport : 'wp_default',
			'host'          => $host,
			'port'          => $port > 0 ? $port : 587,
			'encryption'    => in_array( $enc, [ 'tls', 'ssl', 'none' ], true ) ? $enc : 'tls',
			'username'      => $user,
			'password'      => $pass,
			'from_name'     => $from_name,
			'from_email'    => $from_email,
			'reply_to'      => $reply_to,
			'failover_host' => $fo_host,
			'failover_port' => $fo_port > 0 ? $fo_port : 587,
			'failover_enc'  => in_array( $fo_enc, [ 'tls', 'ssl', 'none' ], true ) ? $fo_enc : 'tls',
			'failover_user' => $fo_user,
			'failover_pass' => $fo_pass,
			'async_queue'   => (bool) get_option( self::OPTION_ASYNC_QUEUE, true ),
		];
	}

	/**
	 * Performs an instant non-sending TCP / TLS / EHLO pre-flight check against the configured SMTP server.
	 *
	 * @return array{ok: bool, message: string, latency_ms: int}
	 */
	public static function probe_smtp_endpoint( string $host, int $port, string $enc = 'tls' ): array {
		$t0 = microtime( true );
		if ( '' === trim( $host ) || $port <= 0 ) {
			return [ 'ok' => false, 'message' => 'SMTP host and port are required.', 'latency_ms' => 0 ];
		}
		$prefix  = 'ssl' === $enc ? 'ssl://' : 'tcp://';
		$errno   = 0;
		$errstr  = '';
		$fp      = @stream_socket_client( $prefix . $host . ':' . $port, $errno, $errstr, 8 );
		$latency = (int) round( ( microtime( true ) - $t0 ) * 1000 );
		if ( ! $fp ) {
			return [
				'ok'         => false,
				'message'    => sprintf( 'Connection refused/timed out to %s:%d (%s)', $host, $port, $errstr ?: "errno {$errno}" ),
				'latency_ms' => $latency,
			];
		}
		stream_set_timeout( $fp, 5 );
		$banner = trim( (string) fgets( $fp, 512 ) );
		fwrite( $fp, "EHLO eemts.local\r\n" );
		$ehlo = trim( (string) fread( $fp, 1024 ) );
		fwrite( $fp, "QUIT\r\n" );
		fclose( $fp );

		$ok = ( 0 === strpos( $banner, '220' ) );
		return [
			'ok'         => $ok,
			'message'    => $ok
				? sprintf( 'Connected to %s:%d in %dms — Banner: %s', $host, $port, $latency, substr( $banner, 0, 90 ) )
				: sprintf( 'Unexpected SMTP banner from %s:%d: %s', $host, $port, substr( $banner ?: $ehlo, 0, 90 ) ),
			'latency_ms' => $latency,
		];
	}

	/**
	 * Dispatches an EEMTS HTML email:
	 * - Immediate synchronous delivery with Primary -> Secondary Failover for OTPs, tests, and retries.
	 * - Automatic queuing into `wp_eemts_mail_logs` for retries if transient network errors occur,
	 *   or optional background queuing for non-urgent operational digests when async_queue is enabled.
	 *
	 * @return array{sent: bool, queued?: bool, error: string, transport: string, duration_ms: int, transcript: string}
	 */
	public static function send( string $to, string $subject, string $html_body, bool $capture_debug = false, string $purpose = 'welcome', string $alt_text = '' ): array {
		$cfg            = self::get_settings();
		$is_urgent_sync = $capture_debug || in_array( $purpose, [ 'welcome', 'pin_reset', 'system_alert', 'retry' ], true ) || 0 === strpos( $purpose, 'test_' );

		if ( ! $is_urgent_sync && ! empty( $cfg['async_queue'] ) ) {
			$log_id = self::record_mail_log( $purpose, $to, $subject, $html_body, $alt_text, 'Queued (Async Background Worker)', 'queued', '', 0, 0, gmdate( 'Y-m-d H:i:s' ) );
			if ( $log_id > 0 ) {
				wp_schedule_single_event( time() + 2, 'eemts_process_mail_queue' );
				return [
					'sent'        => true,
					'queued'      => true,
					'error'       => '',
					'transport'   => 'EEMTS Async Mail Queue',
					'duration_ms' => 1,
					'transcript'  => '',
				];
			}
		}

		// Attempt Primary Transport
		$primary_node = [
			'use_smtp'   => ( 'smtp' === $cfg['transport'] && $cfg['host'] !== '' ),
			'host'       => $cfg['host'],
			'port'       => $cfg['port'],
			'encryption' => $cfg['encryption'],
			'username'   => $cfg['username'],
			'password'   => $cfg['password'],
			'from_name'  => $cfg['from_name'],
			'from_email' => $cfg['from_email'],
			'reply_to'   => $cfg['reply_to'],
			'tier_label' => 'Primary',
		];
		$res = self::dispatch_via_node( $to, $subject, $html_body, $alt_text, $primary_node, $capture_debug, $purpose );

		// Automatic Failover to Secondary SMTP Server if Primary SMTP failed
		if ( ! $res['sent'] && $primary_node['use_smtp'] && '' !== $cfg['failover_host'] ) {
			$failover_node = [
				'use_smtp'   => true,
				'host'       => $cfg['failover_host'],
				'port'       => $cfg['failover_port'],
				'encryption' => $cfg['failover_enc'],
				'username'   => $cfg['failover_user'] !== '' ? $cfg['failover_user'] : $cfg['username'],
				'password'   => $cfg['failover_pass'] !== '' ? $cfg['failover_pass'] : $cfg['password'],
				'from_name'  => $cfg['from_name'],
				'from_email' => $cfg['from_email'],
				'reply_to'   => $cfg['reply_to'],
				'tier_label' => 'Failover',
			];
			$fo_res = self::dispatch_via_node( $to, $subject, $html_body, $alt_text, $failover_node, $capture_debug, $purpose );
			$fo_res['transcript'] = trim( $res['transcript'] . "\n--- FAILOVER TO SECONDARY SMTP ---\n" . $fo_res['transcript'] );
			$res = $fo_res;
		}

		$status     = $res['sent'] ? 'sent' : ( in_array( $purpose, [ 'welcome', 'pin_reset' ], true ) ? 'failed' : 'retrying' );
		$next_retry = ( ! $res['sent'] && ! in_array( $purpose, [ 'welcome', 'pin_reset' ], true ) ) ? gmdate( 'Y-m-d H:i:s', time() + 300 ) : null;
		self::record_mail_log(
			$purpose,
			$to,
			$subject,
			$html_body,
			$alt_text,
			$res['transport'],
			$status,
			$res['error'],
			$res['duration_ms'],
			1,
			$next_retry,
			(string) ( $res['message_id'] ?? '' )
		);

		return $res;
	}

	/**
	 * Executes low-level PHPMailer dispatch against a single transport configuration.
	 *
	 * @param array<string, mixed> $node
	 * @return array{sent: bool, error: string, transport: string, duration_ms: int, transcript: string, message_id: string}
	 */
	private static function dispatch_via_node( string $to, string $subject, string $html_body, string $alt_text, array $node, bool $capture_debug, string $purpose ): array {
		$t0             = microtime( true );
		$use_smtp       = ! empty( $node['use_smtp'] );
		$transport_lbl  = $use_smtp
			? sprintf( 'EEMTS %s SMTP (%s:%d/%s)', $node['tier_label'], $node['host'], $node['port'], strtoupper( (string) $node['encryption'] ) )
			: 'WordPress Default wp_mail() / PHP mail()';
		$captured_error = '';
		$debug_lines    = [];
		$message_id     = '';

		$phpmailer_cb = static function ( $phpmailer ) use ( $node, $use_smtp, $capture_debug, $alt_text, $html_body, &$debug_lines, &$message_id ): void {
			$phpmailer->CharSet       = 'UTF-8';
			$phpmailer->Encoding      = 'quoted-printable';
			$phpmailer->SMTPKeepAlive = false;

			$phpmailer->isHTML( true );
			// Embed bundled EE World & Fish logo assets inline via MIME Content-ID
			$icons_dir = defined( 'EEMTS_PLUGIN_DIR' ) ? trailingslashit( EEMTS_PLUGIN_DIR ) . 'assets/icons/' : '';
			if ( '' !== $icons_dir && method_exists( $phpmailer, 'addStringEmbeddedImage' ) ) {
				$cid_map = [
					'ee-brand-badge'  => 'ee-badge.png',
					'ee-emblem-light' => 'ee-emblem-light.png',
					'ee-logo-light'   => 'ee-logo-light.png',
					'ee-logo-dark'    => 'ee-logo-dark.png',
				];
				foreach ( $cid_map as $cid => $fname ) {
					if ( false !== strpos( $html_body, 'cid:' . $cid ) ) {
						$fpath = $icons_dir . $fname;
						if ( file_exists( $fpath ) && is_readable( $fpath ) ) {
							$bin = (string) file_get_contents( $fpath );
							if ( '' !== $bin ) {
								$phpmailer->addStringEmbeddedImage( $bin, $cid, $fname, 'base64', 'image/png', 'inline' );
							}
						}
					}
				}
			}
			if ( '' !== $alt_text ) {
				$phpmailer->AltBody = $alt_text;
			}
			if ( is_email( (string) $node['from_email'] ) ) {
				try {
					$phpmailer->setFrom( (string) $node['from_email'], (string) $node['from_name'], false );
				} catch ( \Throwable $e ) {
					$phpmailer->From     = (string) $node['from_email'];
					$phpmailer->FromName = (string) $node['from_name'];
				}
				$phpmailer->Sender = ( $use_smtp && is_email( (string) $node['username'] ) ) ? (string) $node['username'] : (string) $node['from_email'];
			}

			if ( $use_smtp ) {
				$phpmailer->isSMTP();
				$phpmailer->Host        = (string) $node['host'];
				$phpmailer->Port        = (int) $node['port'];
				$phpmailer->Timeout     = 15;
				$phpmailer->SMTPAuth    = ( (string) $node['username'] !== '' || (string) $node['password'] !== '' );
				$phpmailer->Username    = (string) $node['username'];
				$phpmailer->Password    = (string) $node['password'];
				$phpmailer->SMTPAutoTLS = ( 'none' !== $node['encryption'] );

				if ( 'ssl' === $node['encryption'] ) {
					$phpmailer->SMTPSecure = 'ssl';
				} elseif ( 'tls' === $node['encryption'] ) {
					$phpmailer->SMTPSecure = 'tls';
				} else {
					$phpmailer->SMTPSecure = '';
				}
			}

			if ( $capture_debug || $use_smtp ) {
				$phpmailer->SMTPDebug   = 2;
				$phpmailer->Debugoutput = static function ( $str, $level ) use ( &$debug_lines ): void {
					$line = trim( (string) $str );
					if ( '' === $line ) {
						return;
					}
					if ( preg_match( '/^(AUTH\s+(PLAIN|LOGIN)|CLIENT -> SERVER:\s*[A-Za-z0-9+\/=]{16,}$)/i', $line ) ) {
						$line = '[AUTH CREDENTIALS REDACTED]';
					}
					if ( count( $debug_lines ) < 40 ) {
						$debug_lines[] = $line;
					}
				};
			}

		};

		$fail_cb = static function ( $wp_error ) use ( &$captured_error ): void {
			if ( is_wp_error( $wp_error ) ) {
				$captured_error = $wp_error->get_error_message();
			}
		};

		$headers = [
			'Auto-Submitted: auto-generated',
			'X-Auto-Response-Suppress: OOF, AutoReply',
			'X-EEMTS-Purpose: ' . sanitize_key( $purpose ),
		];
		if ( is_email( (string) $node['from_email'] ) ) {
			$safe_name = str_replace( [ "\r", "\n", '"' ], '', (string) $node['from_name'] );
			$headers[] = sprintf( 'From: "%s" <%s>', $safe_name, $node['from_email'] );
			$headers[] = sprintf( 'Reply-To: %s', is_email( (string) $node['reply_to'] ) ? $node['reply_to'] : $node['from_email'] );
		}

		add_action( 'phpmailer_init', $phpmailer_cb, 999 );
		add_action( 'wp_mail_failed', $fail_cb, 10, 1 );

		$sent = wp_mail( $to, $subject, $html_body, $headers );

		remove_action( 'phpmailer_init', $phpmailer_cb, 999 );
		remove_action( 'wp_mail_failed', $fail_cb, 10 );

		global $phpmailer;
		if ( is_object( $phpmailer ) ) {
			if ( method_exists( $phpmailer, 'getLastMessageID' ) ) {
				$message_id = (string) ( $phpmailer->getLastMessageID() ?: '' );
			}
			if ( method_exists( $phpmailer, 'smtpClose' ) ) {
				$phpmailer->smtpClose();
			}
		}

		$duration_ms = (int) round( ( microtime( true ) - $t0 ) * 1000 );
		$transcript  = implode( "\n", $debug_lines );

		$log_context = [
			'purpose'    => $purpose,
			'to'         => $to,
			'from'       => $node['from_email'],
			'transport'  => $transport_lbl,
			'smtp_host'  => $use_smtp ? $node['host'] : 'local',
			'smtp_port'  => $use_smtp ? $node['port'] : 0,
			'error'      => $captured_error,
			'transcript' => '' !== $transcript ? substr( $transcript, 0, 2000 ) : '',
		];

		if ( ! $sent ) {
			$server_reply = '';
			foreach ( array_reverse( $debug_lines ) as $dl ) {
				if ( preg_match( '/SERVER\s*->\s*CLIENT:\s*([45]\d{2}\b.*)/i', $dl, $rm ) ) {
					$server_reply = trim( $rm[1] );
					break;
				}
			}
			$err_msg = '' !== $captured_error ? $captured_error : 'wp_mail() returned false (server mail transport rejected or disabled).';
			if ( '' !== $server_reply && false === stripos( $err_msg, $server_reply ) ) {
				$err_msg        .= ' | Server reply: ' . $server_reply;
				$captured_error  = $err_msg;
				$log_context['error'] = $err_msg;
			}
			SystemLogger::error(
				'mail',
				sprintf( 'Email delivery FAILED (%s -> %s) via %s: %s', $purpose, $to, $transport_lbl, $err_msg ),
				$log_context,
				$duration_ms,
				$to
			);
		} elseif ( ! $use_smtp ) {
			SystemLogger::caution(
				'mail',
				sprintf( 'Email handed off via unauthenticated PHP mail() (%s -> %s in %dms). Configure EEMTS Built-In SMTP for Primary inbox placement.', $purpose, $to, $duration_ms ),
				$log_context,
				$duration_ms,
				$to
			);
		} else {
			SystemLogger::info(
				'mail',
				sprintf( 'Email delivered via %s (%s -> %s in %dms)', $transport_lbl, $purpose, $to, $duration_ms ),
				$log_context,
				$duration_ms,
				$to
			);
		}

		return [
			'sent'        => (bool) $sent,
			'error'       => $captured_error,
			'transport'   => $transport_lbl,
			'duration_ms' => $duration_ms,
			'transcript'  => $transcript,
			'message_id'  => $message_id,
		];
	}

	/**
	 * Background queue processor (runs via WP-Cron every 5 minutes or immediate single-event).
	 * Processes `queued` items and retries `retrying` items with exponential backoff (5m -> 15m -> 45m).
	 */
	/**
	 * RELIABILITY (6.9.6, audit P2-9): queued or retrying mail that has been due for more than
	 * $minutes. Any such row means the queue worker is not running often enough, usually because
	 * WP-Cron only fires on site visits. Shown as a warning in WP Admin → System Health.
	 *
	 * @return array{count: int, oldestDueUtc: string}
	 */
	public static function stale_queue_summary( int $minutes = 15 ): array {
		global $wpdb;
		$ml_table = $wpdb->prefix . 'eemts_mail_logs';
		$row      = $wpdb->get_row(
			$wpdb->prepare(
				"SELECT COUNT(id) AS cnt, MIN(next_retry_at) AS oldest FROM {$ml_table}
				 WHERE status IN ('queued', 'retrying') AND attempts < %d
				   AND next_retry_at IS NOT NULL AND next_retry_at <= %s",
				self::MAX_RETRY_ATTEMPTS,
				gmdate( 'Y-m-d H:i:s', time() - max( 1, $minutes ) * 60 )
			),
			ARRAY_A
		);
		return [
			'count'        => (int) ( $row['cnt'] ?? 0 ),
			'oldestDueUtc' => (string) ( $row['oldest'] ?? '' ),
		];
	}

	public static function process_queue( int $batch_limit = 20 ): int {
		global $wpdb;
		$ml_table = $wpdb->prefix . 'eemts_mail_logs';
		if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $ml_table ) ) !== $ml_table ) {
			return 0;
		}
		$now_utc = gmdate( 'Y-m-d H:i:s' );
		$rows    = $wpdb->get_results(
			$wpdb->prepare(
				"SELECT * FROM {$ml_table}
				 WHERE status IN ('queued', 'retrying')
				   AND attempts < %d
				   AND (next_retry_at IS NULL OR next_retry_at <= %s)
				 ORDER BY id ASC
				 LIMIT %d",
				self::MAX_RETRY_ATTEMPTS,
				$now_utc,
				$batch_limit
			)
		) ?: [];

		if ( empty( $rows ) ) {
			return 0;
		}

		$cfg          = self::get_settings();
		$primary_node = [
			'use_smtp'   => ( 'smtp' === $cfg['transport'] && $cfg['host'] !== '' ),
			'host'       => $cfg['host'],
			'port'       => $cfg['port'],
			'encryption' => $cfg['encryption'],
			'username'   => $cfg['username'],
			'password'   => $cfg['password'],
			'from_name'  => $cfg['from_name'],
			'from_email' => $cfg['from_email'],
			'reply_to'   => $cfg['reply_to'],
			'tier_label' => 'Primary',
		];

		$processed = 0;
		foreach ( $rows as $row ) {
			$attempt = (int) $row->attempts + 1;
			$res     = self::dispatch_via_node(
				(string) $row->recipient_email,
				(string) $row->subject,
				(string) $row->html_body,
				(string) ( $row->text_body ?? '' ),
				$primary_node,
				false,
				(string) $row->template_key
			);

			if ( ! $res['sent'] && $primary_node['use_smtp'] && '' !== $cfg['failover_host'] ) {
				$fo_node = [
					'use_smtp'   => true,
					'host'       => $cfg['failover_host'],
					'port'       => $cfg['failover_port'],
					'encryption' => $cfg['failover_enc'],
					'username'   => $cfg['failover_user'] !== '' ? $cfg['failover_user'] : $cfg['username'],
					'password'   => $cfg['failover_pass'] !== '' ? $cfg['failover_pass'] : $cfg['password'],
					'from_name'  => $cfg['from_name'],
					'from_email' => $cfg['from_email'],
					'reply_to'   => $cfg['reply_to'],
					'tier_label' => 'Failover',
				];
				$res = self::dispatch_via_node(
					(string) $row->recipient_email,
					(string) $row->subject,
					(string) $row->html_body,
					(string) ( $row->text_body ?? '' ),
					$fo_node,
					false,
					(string) $row->template_key
				);
			}

			if ( $res['sent'] ) {
				$wpdb->update(
					$ml_table,
					[
						'status'        => 'sent',
						'transport'     => $res['transport'],
						'error_message' => '',
						'duration_ms'   => $res['duration_ms'],
						'attempts'      => $attempt,
						'next_retry_at' => null,
						'message_id'    => $res['message_id'],
					],
					[ 'id' => (int) $row->id ]
				);
			} else {
				$exhausted = ( $attempt >= self::MAX_RETRY_ATTEMPTS );
				$backoff   = (int) ( 300 * pow( 3, max( 0, $attempt - 1 ) ) ); // 5m, 15m, 45m
				$wpdb->update(
					$ml_table,
					[
						'status'        => $exhausted ? 'failed' : 'retrying',
						'transport'     => $res['transport'],
						'error_message' => $res['error'],
						'duration_ms'   => $res['duration_ms'],
						'attempts'      => $attempt,
						'next_retry_at' => $exhausted ? null : gmdate( 'Y-m-d H:i:s', time() + $backoff ),
					],
					[ 'id' => (int) $row->id ]
				);
			}
			$processed++;
		}
		return $processed;
	}

	private static function record_mail_log(
		string $purpose,
		string $to,
		string $subject,
		string $html_body,
		string $alt_text,
		string $transport_lbl,
		string $status,
		string $error_msg,
		int $duration_ms,
		int $attempts = 1,
		?string $next_retry_at = null,
		string $message_id = ''
	): int {
		global $wpdb;
		$ml_table = $wpdb->prefix . 'eemts_mail_logs';
		if ( $wpdb->get_var( $wpdb->prepare( 'SHOW TABLES LIKE %s', $ml_table ) ) !== $ml_table ) {
			return 0;
		}
		$wpdb->insert(
			$ml_table,
			[
				'template_key'    => sanitize_key( $purpose ?: 'general' ),
				'recipient_email' => sanitize_email( $to ),
				'subject'         => sanitize_text_field( $subject ),
				'html_body'       => $html_body,
				'text_body'       => $alt_text,
				'transport'       => sanitize_text_field( $transport_lbl ),
				'status'          => $status,
				'error_message'   => $error_msg,
				'duration_ms'     => $duration_ms,
				'attempts'        => $attempts,
				'next_retry_at'   => $next_retry_at,
				'message_id'      => sanitize_text_field( $message_id ),
				'created_at'      => current_time( 'mysql' ),
			]
		);
		$ins_id   = (int) $wpdb->insert_id;
		$total_ml = (int) $wpdb->get_var( "SELECT COUNT(id) FROM {$ml_table}" );
		if ( $total_ml > 500 ) {
			$cut_id = (int) $wpdb->get_var( "SELECT id FROM {$ml_table} ORDER BY id DESC LIMIT 1 OFFSET 500" );
			if ( $cut_id > 0 ) {
				$wpdb->query( $wpdb->prepare( "DELETE FROM {$ml_table} WHERE id <= %d AND status NOT IN ('queued', 'retrying')", $cut_id ) );
			}
		}
		return $ins_id;
	}

	/**
	 * Retries sending a previously logged email from wp_eemts_mail_logs.
	 *
	 * @return array<string, mixed>
	 */
	public static function retry_mail_log( int $log_id ): array {
		global $wpdb;
		$ml_table = $wpdb->prefix . 'eemts_mail_logs';
		$row      = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$ml_table} WHERE id = %d", $log_id ) );
		if ( ! $row ) {
			return [ 'sent' => false, 'error' => 'Mail log entry not found.' ];
		}
		return self::send(
			(string) $row->recipient_email,
			(string) $row->subject,
			(string) $row->html_body,
			true,
			'retry',
			(string) ( $row->text_body ?? '' )
		);
	}
}
