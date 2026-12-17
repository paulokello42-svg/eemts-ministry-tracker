<?php
namespace EEMTS\Quality;

use EEMTS\Api\Controllers\ScaleReadController;
use EEMTS\Api\RestRoutes;
use EEMTS\Auth\RbacGuard;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Automated Data Quality, Anomaly Detection & Completeness Scorecard Engine (v6.12.0 Wave D, Items #2 & #6).
 */
class DataQualityEngine {

	private const NOISE_WORDS = [
		'church', 'chapel', 'parish', 'ministry', 'ministries', 'fellowship',
		'tabernacle', 'congregation', 'assembly', 'assemblies', 'cathedral',
		'center', 'centre', 'mission', 'christian', 'evangelical', 'international', 'the', 'of',
	];

	public static function normalize_church_name( string $name ): string {
		$lower = strtolower( trim( $name ) );
		$clean = (string) preg_replace( '/[^a-z0-9\s]/', ' ', $lower );
		$parts = array_values( array_filter( preg_split( '/\s+/', $clean ) ?: [], static fn( $w ) => '' !== $w ) );
		if ( empty( $parts ) ) {
			return '';
		}
		$filtered = array_values( array_filter( $parts, static fn( $w ) => ! in_array( $w, self::NOISE_WORDS, true ) ) );
		return implode( ' ', ! empty( $filtered ) ? $filtered : $parts );
	}

	/**
	 * Detects likely duplicate church records within the same nation.
	 *
	 * @param array<int, array<string, mixed>> $churches
	 * @return array<int, array<string, mixed>>
	 */
	public static function detect_duplicate_churches( array $churches ): array {
		$by_nation = [];
		foreach ( $churches as $c ) {
			$nid = (int) ( $c['nation_id'] ?? 0 );
			$nm  = trim( (string) ( $c['name'] ?? '' ) );
			if ( $nid <= 0 || '' === $nm ) {
				continue;
			}
			$by_nation[ $nid ][] = [
				'id'   => (int) ( $c['id'] ?? 0 ),
				'name' => $nm,
				'city' => trim( (string) ( $c['city_town'] ?? '' ) ),
				'norm' => self::normalize_church_name( $nm ),
			];
		}

		$dupes = [];
		foreach ( $by_nation as $nid => $items ) {
			$count = count( $items );
			if ( $count < 2 ) {
				continue;
			}
			$limit = min( $count, 400 );
			for ( $i = 0; $i < $limit; $i++ ) {
				$a = $items[ $i ];
				if ( '' === $a['norm'] ) {
					continue;
				}
				for ( $j = $i + 1; $j < $limit; $j++ ) {
					$b = $items[ $j ];
					if ( '' === $b['norm'] ) {
						continue;
					}
					$reason     = '';
					$similarity = 0;
					if ( $a['norm'] === $b['norm'] ) {
						$reason     = 'Exact normalized name match';
						$similarity = 100;
					} else {
						$min_len = min( strlen( $a['norm'] ), strlen( $b['norm'] ) );
						$lev     = ( $min_len >= 5 && strlen( $a['norm'] ) <= 80 && strlen( $b['norm'] ) <= 80 )
							? levenshtein( $a['norm'], $b['norm'] )
							: 99;
						if ( $lev <= 2 ) {
							$reason     = 'Spelling near-match';
							$similarity = 92;
						} else {
							$pct = 0.0;
							similar_text( $a['norm'], $b['norm'], $pct );
							if ( $pct >= 85.0 ) {
								$reason     = 'High name similarity';
								$similarity = (int) round( $pct );
							}
						}
					}

					if ( '' !== $reason ) {
						$dupes[] = [
							'nationId'   => $nid,
							'churchA'    => [ 'id' => $a['id'], 'name' => $a['name'], 'city' => $a['city'] ],
							'churchB'    => [ 'id' => $b['id'], 'name' => $b['name'], 'city' => $b['city'] ],
							'similarity' => $similarity,
							'reason'     => $reason,
						];
					}
				}
			}
		}

		return $dupes;
	}

	/**
	 * Runs statistical and temporal anomaly checks over workshops and implementations.
	 *
	 * @param array<int, array<string, mixed>> $workshops
	 * @param array<int, array<string, mixed>> $implementations
	 * @return array<int, array<string, mixed>>
	 */
	public static function detect_record_anomalies( array $workshops, array $implementations, int $now_ts = 0 ): array {
		$now_ts   = $now_ts > 0 ? $now_ts : time();
		$max_year = (int) gmdate( 'Y', $now_ts ) + 2;
		$today    = gmdate( 'Y-m-d', $now_ts );
		$stale_dt = gmdate( 'Y-m-d', $now_ts - ( 30 * 86400 ) );
		$out      = [];

		$add = static function ( int $nid, int $zid, string $etype, string $eref, string $rule, string $sev, string $title, array $details ) use ( &$out ): void {
			$out[] = [
				'fingerprint' => sha1( "{$etype}|{$eref}|{$rule}" ),
				'nationId'    => $nid,
				'zoneId'      => $zid,
				'entityType'  => $etype,
				'entityRef'   => $eref,
				'ruleCode'    => $rule,
				'severity'    => $sev,
				'title'       => $title,
				'details'     => $details,
			];
		};

		foreach ( $workshops as $w ) {
			$code   = (string) ( $w['code'] ?? '' );
			$nid    = (int) ( $w['nation_id'] ?? 0 );
			$zid    = (int) ( $w['zone_id'] ?? 0 );
			$sd     = trim( (string) ( $w['start_date'] ?? '' ) );
			$ed     = trim( (string) ( $w['end_date'] ?? '' ) );
			$status = (string) ( $w['status'] ?? '' );
			$pax    = (int) ( $w['participants_count'] ?? 0 );
			$chr    = (int) ( $w['churches'] ?? 0 );
			$books  = (int) ( $w['tb_used'] ?? 0 ) + (int) ( $w['ab_used'] ?? 0 );
			$scount = array_key_exists( 'story_count', $w ) ? (int) $w['story_count'] : -1;

			if ( '' !== $sd && '' !== $ed && $ed < $sd ) {
				$add( $nid, $zid, 'workshop', $code, 'IMPOSSIBLE_DATES', 'high', "Workshop {$code} end date is earlier than start date", [ 'startDate' => $sd, 'endDate' => $ed ] );
			} elseif ( '' !== $sd && preg_match( '/^(\d{4})-/', $sd, $ym ) && ( (int) $ym[1] < 1960 || (int) $ym[1] > $max_year ) ) {
				$add( $nid, $zid, 'workshop', $code, 'IMPOSSIBLE_DATES', 'high', "Workshop {$code} has an out-of-range year ({$sd})", [ 'startDate' => $sd ] );
			}

			if ( $pax > 100 && ( 0 === $books || ( $chr > 0 && ( $pax / $chr ) > 80 ) ) ) {
				$add( $nid, $zid, 'workshop', $code, 'HIGH_TRAINEE_RATIO', 'medium', "Workshop {$code} reports unusually high trainees ({$pax}) vs churches/materials", [ 'participants' => $pax, 'churches' => $chr, 'booksUsed' => $books ] );
			}

			if ( 'Completed' === $status && 0 === $scount ) {
				$add( $nid, $zid, 'workshop', $code, 'COMPLETED_MISSING_STORY', 'medium', "Completed workshop {$code} is missing a field story", [ 'status' => $status ] );
			}
		}

		foreach ( $implementations as $im ) {
			$code     = (string) ( $im['code'] ?? '' );
			$nid      = (int) ( $im['nation_id'] ?? 0 );
			$zid      = (int) ( $im['zone_id'] ?? 0 );
			$sd       = trim( (string) ( $im['start_date'] ?? '' ) );
			$gd       = trim( (string) ( $im['grad_date'] ?? '' ) );
			$status   = (string) ( $im['status'] ?? '' );
			$enrolled = (int) ( $im['enrolled_participants'] ?? 0 );
			$grad     = (int) ( $im['grad_participants'] ?? 0 );
			$scount   = array_key_exists( 'story_count', $im ) ? (int) $im['story_count'] : -1;

			if ( $enrolled > 0 && $grad > $enrolled ) {
				$add( $nid, $zid, 'implementation', $code, 'GRAD_EXCEEDS_ENROLLED', 'high', "Implementation {$code} graduates ({$grad}) exceed enrolled ({$enrolled})", [ 'enrolled' => $enrolled, 'graduated' => $grad ] );
			}

			if ( '' !== $sd && '' !== $gd && $gd < $sd ) {
				$add( $nid, $zid, 'implementation', $code, 'IMPOSSIBLE_DATES', 'high', "Implementation {$code} graduation date precedes start date", [ 'startDate' => $sd, 'gradDate' => $gd ] );
			} elseif ( '' !== $sd && preg_match( '/^(\d{4})-/', $sd, $ym ) && ( (int) $ym[1] < 1960 || (int) $ym[1] > $max_year ) ) {
				$add( $nid, $zid, 'implementation', $code, 'IMPOSSIBLE_DATES', 'high', "Implementation {$code} has an out-of-range year ({$sd})", [ 'startDate' => $sd ] );
			}

			if ( 'Graduated' === $status && 0 === $scount ) {
				$add( $nid, $zid, 'implementation', $code, 'COMPLETED_MISSING_STORY', 'medium', "Graduated church {$code} is missing a story", [ 'status' => $status ] );
			}

			if ( 'Currently Ongoing' === $status && '' !== $gd && $gd < $stale_dt ) {
				$add( $nid, $zid, 'implementation', $code, 'STALE_ONGOING', 'low', "Implementation {$code} has been ongoing past graduation date ({$gd})", [ 'gradDate' => $gd, 'today' => $today ] );
			}
		}

		return $out;
	}

	/**
	 * Computes overall & per-nation completeness scorecards across 4 weighted pillars.
	 *
	 * @param array<int, array<string, mixed>> $nations
	 * @param array<int, array<string, mixed>> $workshops
	 * @param array<int, array<string, mixed>> $implementations
	 * @param array<int, array<string, mixed>> $churches
	 * @param array<int, array<string, mixed>> $anomalies
	 * @return array<string, mixed>
	 */
	public static function compute_scorecard( array $nations, array $workshops, array $implementations, array $churches, array $anomalies, int $now_ts = 0 ): array {
		$now_ts     = $now_ts > 0 ? $now_ts : time();
		$today      = gmdate( 'Y-m-d', $now_ts );
		$sched_late = gmdate( 'Y-m-d', $now_ts - ( 14 * 86400 ) );

		$buckets = [];
		foreach ( $nations as $n ) {
			$nid = (int) ( $n['id'] ?? 0 );
			if ( $nid > 0 ) {
				$buckets[ $nid ] = [
					'nationId'   => $nid,
					'nationName' => (string) ( $n['name'] ?? "Nation #{$nid}" ),
					'workshops'  => [],
					'impls'      => [],
					'churches'   => [],
					'anomalies'  => [],
				];
			}
		}

		foreach ( $workshops as $w ) {
			$nid = (int) ( $w['nation_id'] ?? 0 );
			if ( isset( $buckets[ $nid ] ) ) {
				$buckets[ $nid ]['workshops'][] = $w;
			}
		}
		foreach ( $implementations as $im ) {
			$nid = (int) ( $im['nation_id'] ?? 0 );
			if ( isset( $buckets[ $nid ] ) ) {
				$buckets[ $nid ]['impls'][] = $im;
			}
		}
		foreach ( $churches as $c ) {
			$nid = (int) ( $c['nation_id'] ?? 0 );
			if ( isset( $buckets[ $nid ] ) ) {
				$buckets[ $nid ]['churches'][] = $c;
			}
		}
		foreach ( $anomalies as $a ) {
			if ( isset( $a['status'] ) && 'open' !== $a['status'] ) {
				continue;
			}
			$nid = (int) ( $a['nationId'] ?? $a['nation_id'] ?? 0 );
			if ( isset( $buckets[ $nid ] ) ) {
				$buckets[ $nid ]['anomalies'][] = $a;
			}
		}

		$score_group = static function ( array $ws, array $ims, array $oms ) use ( $today, $sched_late ): array {
			$done_total = 0;
			$done_story = 0;
			$rec_total  = 0;
			$rec_fields = 0;
			$timely_tot = 0;
			$timely_ok  = 0;

			foreach ( $ws as $w ) {
				$rec_total++;
				if ( '' !== trim( (string) ( $w['host'] ?? '' ) ) && '' !== trim( (string) ( $w['location'] ?? '' ) ) && '' !== trim( (string) ( $w['start_date'] ?? '' ) ) ) {
					$rec_fields++;
				}
				$st = (string) ( $w['status'] ?? '' );
				if ( 'Completed' === $st ) {
					$done_total++;
					if ( (int) ( $w['story_count'] ?? 1 ) > 0 ) {
						$done_story++;
					}
				}
				if ( 'Cancelled' !== $st ) {
					$timely_tot++;
					$sd = trim( (string) ( $w['start_date'] ?? '' ) );
					if ( ! ( 'Scheduled' === $st && '' !== $sd && $sd < $sched_late ) ) {
						$timely_ok++;
					}
				}
			}

			foreach ( $ims as $im ) {
				$rec_total++;
				if ( '' !== trim( (string) ( $im['church'] ?? '' ) ) && '' !== trim( (string) ( $im['coord_name'] ?? '' ) ) && '' !== trim( (string) ( $im['start_date'] ?? '' ) ) ) {
					$rec_fields++;
				}
				$st = (string) ( $im['status'] ?? '' );
				if ( 'Graduated' === $st ) {
					$done_total++;
					if ( (int) ( $im['story_count'] ?? 1 ) > 0 ) {
						$done_story++;
					}
				}
				if ( 'Halted' !== $st ) {
					$timely_tot++;
					$gd = trim( (string) ( $im['grad_date'] ?? '' ) );
					$sd = trim( (string) ( $im['start_date'] ?? '' ) );
					$is_overdue = ( 'Currently Ongoing' === $st && '' !== $gd && $gd < $today )
						|| ( 'Scheduled' === $st && '' !== $sd && $sd < $sched_late );
					if ( ! $is_overdue ) {
						$timely_ok++;
					}
				}
			}

			$penalty = 0;
			foreach ( $oms as $a ) {
				$sev      = (string) ( $a['severity'] ?? 'medium' );
				$penalty += 'high' === $sev ? 15 : ( 'medium' === $sev ? 7 : 3 );
			}

			$story_pct  = $done_total > 0 ? (int) round( ( $done_story / $done_total ) * 100 ) : 100;
			$field_pct  = $rec_total > 0 ? (int) round( ( $rec_fields / $rec_total ) * 100 ) : 100;
			$timely_pct = $timely_tot > 0 ? (int) round( ( $timely_ok / $timely_tot ) * 100 ) : 100;
			$integ_pct  = max( 0, 100 - min( 100, $penalty ) );
			$overall    = (int) round( $story_pct * 0.30 + $field_pct * 0.25 + $timely_pct * 0.25 + $integ_pct * 0.20 );
			$grade      = $overall >= 90 ? 'A' : ( $overall >= 75 ? 'B' : ( $overall >= 60 ? 'C' : 'D' ) );

			return [
				'overallScore' => $overall,
				'grade'        => $grade,
				'recordCount'  => $rec_total,
				'openAnomalies' => count( $oms ),
				'pillars'      => [
					'storyCompleteness'   => $story_pct,
					'fieldCompleteness'   => $field_pct,
					'reportingTimeliness' => $timely_pct,
					'dataIntegrity'       => $integ_pct,
				],
			];
		};

		$nation_scores = [];
		foreach ( $buckets as $b ) {
			$scored          = $score_group( $b['workshops'], $b['impls'], $b['anomalies'] );
			$nation_scores[] = [
				'nationId'   => $b['nationId'],
				'nationName' => $b['nationName'],
			] + $scored;
		}
		usort( $nation_scores, static fn( array $a, array $b ): int => $a['overallScore'] <=> $b['overallScore'] );

		$open_all = array_values( array_filter( $anomalies, static fn( array $a ): bool => ! isset( $a['status'] ) || 'open' === $a['status'] ) );
		$overall  = $score_group( $workshops, $implementations, $open_all );

		return [
			'overall'   => $overall,
			'byNation'  => $nation_scores,
		];
	}

	/**
	 * Scans scoped nations and optionally persists newly discovered open anomalies.
	 *
	 * @param int[]                $nation_ids
	 * @param array<string, mixed> $ctx
	 * @return array<string, mixed>
	 */
	public static function scan_for_nations( array $nation_ids, bool $persist = true, array $ctx = [] ): array {
		global $wpdb;
		if ( ! isset( $wpdb ) ) {
			return [ 'nations' => [], 'workshops' => [], 'implementations' => [], 'churches' => [], 'anomalies' => [], 'duplicates' => [] ];
		}
		$nids = array_values( array_filter( array_map( 'intval', $nation_ids ), static fn( int $id ): bool => $id > 0 ) );
		if ( empty( $nids ) ) {
			return [ 'nations' => [], 'workshops' => [], 'implementations' => [], 'churches' => [], 'anomalies' => [], 'duplicates' => [] ];
		}
		$p  = $wpdb->prefix;
		$ph = implode( ',', array_fill( 0, count( $nids ), '%d' ) );

		$sub_w  = ! empty( $ctx ) ? ScaleReadController::subscope_sql_clause( $ctx, 'w.zone_id', 'w.church_id' ) : [ 'sql' => '', 'params' => [] ];
		$sub_im = ! empty( $ctx ) ? ScaleReadController::subscope_sql_clause( $ctx, 'im.zone_id', 'im.church_id' ) : [ 'sql' => '', 'params' => [] ];
		$sub_ch = ! empty( $ctx ) ? ScaleReadController::subscope_sql_clause( $ctx, 'zone_id', 'id' ) : [ 'sql' => '', 'params' => [] ];
		$sub_an = ! empty( $ctx ) && ! empty( $ctx['isZoneScoped'] ) && empty( $ctx['isChurchScoped'] )
			? ScaleReadController::subscope_sql_clause( $ctx, 'zone_id', 'zone_id' )
			: [ 'sql' => '', 'params' => [] ];

		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$nations = (array) $wpdb->get_results( $wpdb->prepare( "SELECT id, name FROM {$p}eemts_nations WHERE id IN ({$ph}) AND is_active = 1", ...$nids ), ARRAY_A );

		$ws_where = "w.nation_id IN ({$ph})" . ( '' !== $sub_w['sql'] ? ' AND ' . $sub_w['sql'] : '' );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$workshops = (array) $wpdb->get_results( $wpdb->prepare(
			"SELECT w.code, w.nation_id, w.zone_id, w.host, w.location, w.start_date, w.end_date, w.status, w.churches, w.participants_count, w.tb_used, w.ab_used
			 FROM {$p}eemts_workshops w WHERE {$ws_where} ORDER BY w.id DESC LIMIT 1500",
			...array_merge( $nids, $sub_w['params'] )
		), ARRAY_A );

		$im_where = "im.nation_id IN ({$ph})" . ( '' !== $sub_im['sql'] ? ' AND ' . $sub_im['sql'] : '' );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$implementations = (array) $wpdb->get_results( $wpdb->prepare(
			"SELECT im.code, im.nation_id, im.zone_id, im.church, im.coord_name, im.start_date, im.grad_date, im.status, im.enrolled_participants, im.grad_participants
			 FROM {$p}eemts_implementations im WHERE {$im_where} ORDER BY im.id DESC LIMIT 1500",
			...array_merge( $nids, $sub_im['params'] )
		), ARRAY_A );

		// Single grouped query replaces correlated per-row story subqueries.
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$story_rows = (array) $wpdb->get_results( $wpdb->prepare(
			"SELECT record_type, record_code, COUNT(*) AS cnt
			 FROM {$p}eemts_stories
			 WHERE record_type IN ('workshop', 'implementation') AND nation_id IN ({$ph})
			 GROUP BY record_type, record_code",
			...$nids
		), ARRAY_A );
		$story_map = [];
		foreach ( $story_rows as $sr ) {
			$story_map[ (string) $sr['record_type'] . ':' . (string) $sr['record_code'] ] = (int) $sr['cnt'];
		}
		foreach ( $workshops as &$w ) {
			$w['story_count'] = $story_map[ 'workshop:' . (string) ( $w['code'] ?? '' ) ] ?? 0;
		}
		unset( $w );
		foreach ( $implementations as &$im ) {
			$im['story_count'] = $story_map[ 'implementation:' . (string) ( $im['code'] ?? '' ) ] ?? 0;
		}
		unset( $im );

		$ch_where = "nation_id IN ({$ph}) AND is_active = 1" . ( '' !== $sub_ch['sql'] ? ' AND ' . $sub_ch['sql'] : '' );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$churches = (array) $wpdb->get_results( $wpdb->prepare(
			"SELECT id, nation_id, zone_id, name, city_town FROM {$p}eemts_churches WHERE {$ch_where} LIMIT 1500",
			...array_merge( $nids, $sub_ch['params'] )
		), ARRAY_A );

		$detected   = self::detect_record_anomalies( $workshops, $implementations );
		$duplicates = self::detect_duplicate_churches( $churches );

		if ( $persist && ! empty( $detected ) ) {
			$t_anom = $p . 'eemts_dq_anomalies';
			foreach ( $detected as $item ) {
				$wpdb->query(
					$wpdb->prepare(
						"INSERT INTO {$t_anom} (fingerprint, nation_id, zone_id, entity_type, entity_ref, rule_code, severity, title, details_json, status)
						 VALUES (%s, %d, %d, %s, %s, %s, %s, %s, %s, 'open')
						 ON DUPLICATE KEY UPDATE title = VALUES(title), severity = VALUES(severity), details_json = VALUES(details_json)",
						$item['fingerprint'],
						$item['nationId'],
						$item['zoneId'],
						$item['entityType'],
						$item['entityRef'],
						$item['ruleCode'],
						$item['severity'],
						$item['title'],
						(string) wp_json_encode( $item['details'] )
					)
				);
			}
		}

		$an_where = "nation_id IN ({$ph})" . ( '' !== $sub_an['sql'] ? ' AND ' . $sub_an['sql'] : '' );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare
		$saved_rows = (array) $wpdb->get_results( $wpdb->prepare(
			"SELECT id, fingerprint, nation_id, zone_id, entity_type, entity_ref, rule_code, severity, title, details_json, status, resolved_by, detected_at
			 FROM {$p}eemts_dq_anomalies WHERE {$an_where} ORDER BY FIELD(status, 'open', 'resolved', 'dismissed'), FIELD(severity, 'high', 'medium', 'low'), id DESC LIMIT 200",
			...array_merge( $nids, $sub_an['params'] )
		), ARRAY_A );

		$anomalies_out = ! empty( $saved_rows )
			? array_map( static function ( array $r ): array {
				return [
					'id'         => (int) $r['id'],
					'nationId'   => (int) $r['nation_id'],
					'entityType' => (string) $r['entity_type'],
					'entityRef'  => (string) $r['entity_ref'],
					'ruleCode'   => (string) $r['rule_code'],
					'severity'   => (string) $r['severity'],
					'title'      => (string) $r['title'],
					'details'    => json_decode( (string) ( $r['details_json'] ?? '' ), true ) ?: [],
					'status'     => (string) $r['status'],
					'resolvedBy' => (string) ( $r['resolved_by'] ?? '' ),
					'detectedAt' => (string) ( $r['detected_at'] ?? '' ),
				];
			}, $saved_rows )
			: $detected;

		return [
			'nations'         => $nations,
			'workshops'       => $workshops,
			'implementations' => $implementations,
			'churches'        => $churches,
			'anomalies'       => $anomalies_out,
			'duplicates'      => $duplicates,
		];
	}

	public static function scan_recent( int $limit = 500 ): void {
		global $wpdb;
		if ( ! isset( $wpdb ) ) {
			return;
		}
		$p    = $wpdb->prefix;
		$nids = array_values( array_filter( array_map( 'intval', (array) $wpdb->get_col(
			$wpdb->prepare( "SELECT id FROM {$p}eemts_nations WHERE is_active = 1 LIMIT %d", max( 1, min( 300, $limit ) ) )
		) ) ) );
		if ( ! empty( $nids ) ) {
			self::scan_for_nations( $nids, true );
		}
	}

	public static function handle_get_scorecard( \WP_REST_Request $request ): \WP_REST_Response {
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}

		$nation     = sanitize_text_field( (string) ( $request->get_param( 'nation' ) ?? '' ) );
		$nids       = ScaleReadController::resolve_scoped_nation_ids( $ctx, $nation );
		$can_write  = ! empty( $ctx['isAdmin'] ) || ! empty( $ctx['canEnterRecords'] ) || ! empty( $ctx['isContinentalCommsOrAdmin'] );
		$rescan_req = '1' === (string) ( $request->get_param( 'rescan' ) ?? '0' );
		$persist    = $rescan_req && $can_write;

		$data_ver = (string) get_option( 'eemts_data_version', '1' );
		$cache_k  = 'dq_' . $data_ver . '_' . md5( (string) wp_json_encode( [ $nids, $ctx['allowedZoneIds'] ?? [], $ctx['allowedChurchIds'] ?? [] ] ) );
		if ( ! $persist && function_exists( 'wp_cache_get' ) ) {
			$cached = wp_cache_get( $cache_k, 'eemts_dq_v1' );
			if ( is_array( $cached ) ) {
				return new \WP_REST_Response( $cached, 200 );
			}
		}

		$scan  = self::scan_for_nations( $nids, $persist, $ctx );
		$score = self::compute_scorecard(
			$scan['nations'],
			$scan['workshops'],
			$scan['implementations'],
			$scan['churches'],
			$scan['anomalies']
		);

		$payload = [
			'success'    => true,
			'scorecard'  => $score,
			'anomalies'  => array_slice( $scan['anomalies'], 0, 100 ),
			'duplicates' => array_slice( $scan['duplicates'], 0, 50 ),
		];
		if ( function_exists( 'wp_cache_set' ) ) {
			wp_cache_set( $cache_k, $payload, 'eemts_dq_v1', 120 );
		}

		return new \WP_REST_Response( $payload, 200 );
	}

	public static function handle_update_anomaly_status( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$ctx = RestRoutes::current_context();
		if ( isset( $ctx['error'] ) ) {
			return new \WP_REST_Response( $ctx, 401 );
		}
		if ( empty( $ctx['isAdmin'] ) && empty( $ctx['canEnterRecords'] ) && empty( $ctx['isContinentalCommsOrAdmin'] ) ) {
			return new \WP_REST_Response( [ 'error' => 'View-Only Role: You do not have permission to update data quality flags.' ], 403 );
		}

		$id     = (int) $request->get_param( 'id' );
		$params = $request->get_json_params() ?: $request->get_params();
		$status = sanitize_key( (string) ( $params['status'] ?? 'resolved' ) );
		if ( ! in_array( $status, [ 'open', 'resolved', 'dismissed' ], true ) ) {
			return new \WP_REST_Response( [ 'error' => 'Invalid anomaly status.' ], 400 );
		}

		$t_anom = $wpdb->prefix . 'eemts_dq_anomalies';
		$row    = $wpdb->get_row( $wpdb->prepare( "SELECT id, nation_id, entity_ref, rule_code FROM {$t_anom} WHERE id = %d LIMIT 1", $id ) );
		if ( ! $row ) {
			return new \WP_REST_Response( [ 'error' => 'Anomaly record not found.' ], 404 );
		}

		$nids = ScaleReadController::resolve_scoped_nation_ids( $ctx, '' );
		if ( empty( $ctx['isAdmin'] ) && ! in_array( (int) $row->nation_id, $nids, true ) ) {
			return new \WP_REST_Response( [ 'error' => 'Permission denied: Anomaly is outside your jurisdiction.' ], 403 );
		}

		$wpdb->update(
			$t_anom,
			[
				'status'      => $status,
				'resolved_by' => 'open' === $status ? '' : (string) $ctx['email'],
				'resolved_at' => 'open' === $status ? null : current_time( 'mysql' ),
			],
			[ 'id' => $id ]
		);

		RbacGuard::log_audit(
			(string) $ctx['email'],
			(string) $ctx['name'],
			(string) $ctx['role'],
			'DQ_ANOMALY_' . strtoupper( $status ),
			"Marked anomaly #{$id} ({$row->entity_ref} / {$row->rule_code}) as {$status}."
		);

		return new \WP_REST_Response( [ 'success' => true, 'id' => $id, 'status' => $status ], 200 );
	}
}
