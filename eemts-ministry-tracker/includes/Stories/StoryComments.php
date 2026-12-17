<?php
namespace EEMTS\Stories;

use EEMTS\Api\RestRoutes;
use EEMTS\Auth\RbacGuard;
use EEMTS\Auth\SessionManager;
use EEMTS\Mail\EmailTemplate;
use EEMTS\Mail\SmtpMailer;
use EEMTS\Pwa\PwaHandler;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Review comments on field stories (6.11, STORIES_MAGAZINE_SPEC §5).
 *
 * Comments belong to the story's national ministry: RbacGuard::can_comment_on_story() decides who can
 * see, write, reply to and resolve them, and everyone else gets 403 here and no comment data anywhere.
 * Bodies are plain text, never sent to Google Drive, machine translation or email.
 */
class StoryComments {

	public const MAX_BODY      = 2000;
	public const MAX_QUOTE     = 500;
	public const EDIT_WINDOW_S = 900;
	public const MAIL_THROTTLE = 3600;

	/** Fields a comment can be anchored to: the whole story, the headline, quote, body or a photo caption. */
	private const FIELD_KEY_RX = '/^(story|title|direct_quote|caption|photo:\d{1,12})$/';

	/**
	 * The story with what the access rule needs: nation, LAT, church and author.
	 *
	 * @return array{id:int, record_type:string, record_code:string, story_title:string, author_email:string, nation:string, zone_id:int, church_id:int, host:string}|null
	 */
	public static function story_row( int $story_id ): ?array {
		global $wpdb;
		$st = $wpdb->get_row(
			$wpdb->prepare( "SELECT id, record_type, record_code, nation_id, zone_id, church_id, location_label, story_title, created_by_email FROM {$wpdb->prefix}eemts_stories WHERE id = %d LIMIT 1", $story_id ),
			ARRAY_A
		);
		if ( ! is_array( $st ) ) {
			return null;
		}
		if ( 'standalone' === (string) $st['record_type'] ) {
			$nation = (string) $wpdb->get_var(
				$wpdb->prepare( "SELECT name FROM {$wpdb->prefix}eemts_nations WHERE id = %d LIMIT 1", (int) ( $st['nation_id'] ?? 0 ) )
			);
			if ( '' === $nation ) {
				return null;
			}
			return [
				'id'           => (int) $st['id'],
				'record_type'  => 'standalone',
				'record_code'  => (string) $st['record_code'],
				'story_title'  => (string) $st['story_title'],
				'author_email' => strtolower( trim( (string) $st['created_by_email'] ) ),
				'nation'       => $nation,
				'zone_id'      => (int) ( $st['zone_id'] ?? 0 ),
				'church_id'    => (int) ( $st['church_id'] ?? 0 ),
				'host'         => (string) ( $st['location_label'] ?? '' ),
			];
		}
		$is_ws  = 'workshop' === (string) $st['record_type'];
		$parent = $wpdb->get_row(
			$wpdb->prepare(
				"SELECT n.name AS nation, r.zone_id, r.church_id, r.%i AS host_name FROM %i r INNER JOIN {$wpdb->prefix}eemts_nations n ON r.nation_id = n.id WHERE r.code = %s LIMIT 1",
				$is_ws ? 'host' : 'church',
				$wpdb->prefix . ( $is_ws ? 'eemts_workshops' : 'eemts_implementations' ),
				(string) $st['record_code']
			),
			ARRAY_A
		);
		if ( ! is_array( $parent ) ) {
			return null;
		}
		return [
			'id'           => (int) $st['id'],
			'record_type'  => $is_ws ? 'workshop' : 'implementation',
			'record_code'  => (string) $st['record_code'],
			'story_title'  => (string) $st['story_title'],
			'author_email' => strtolower( trim( (string) $st['created_by_email'] ) ),
			'nation'       => (string) $parent['nation'],
			'zone_id'      => (int) ( $parent['zone_id'] ?? 0 ),
			'church_id'    => (int) ( $parent['church_id'] ?? 0 ),
			'host'         => (string) ( $parent['host_name'] ?? '' ),
		];
	}

	/**
	 * @param array<string, mixed> $ctx
	 * @param array<string, mixed> $story story_row()
	 */
	public static function can_comment( array $ctx, array $story ): bool {
		if ( isset( $ctx['error'] ) ) {
			return false;
		}
		return RbacGuard::can_comment_on_story(
			$ctx,
			(string) $story['nation'],
			(int) $story['zone_id'],
			(int) $story['church_id'],
			(string) $story['author_email'],
			RestRoutes::collect_allowed_nations( $ctx )
		);
	}

	/**
	 * Unresolved threads per story.
	 *
	 * @param int[] $story_ids
	 * @return array<int, int>
	 */
	public static function open_counts( array $story_ids ): array {
		global $wpdb;
		$ids = array_values( array_unique( array_filter( array_map( 'intval', $story_ids ), static fn ( int $id ): bool => $id > 0 ) ) );
		if ( empty( $ids ) ) {
			return [];
		}
		$ph  = implode( ',', array_fill( 0, count( $ids ), '%d' ) );
		$out = [];
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- $ph is one %d per id.
		foreach ( (array) $wpdb->get_results( $wpdb->prepare( "SELECT story_id, COUNT(*) AS cnt FROM {$wpdb->prefix}eemts_story_comments WHERE story_id IN ({$ph}) AND parent_id = 0 AND resolved_at IS NULL GROUP BY story_id", ...$ids ) ) as $r ) {
			$out[ (int) $r->story_id ] = (int) $r->cnt;
		}
		return $out;
	}

	/**
	 * Removes every comment of the given stories. Call it wherever a story is deleted.
	 *
	 * @param int[] $story_ids
	 */
	public static function delete_for_stories( array $story_ids ): int {
		global $wpdb;
		$ids = array_values( array_unique( array_filter( array_map( 'intval', $story_ids ), static fn ( int $id ): bool => $id > 0 ) ) );
		if ( empty( $ids ) ) {
			return 0;
		}
		$ph = implode( ',', array_fill( 0, count( $ids ), '%d' ) );
		// phpcs:ignore WordPress.DB.PreparedSQL.InterpolatedNotPrepared, WordPress.DB.PreparedSQLPlaceholders.UnfinishedPrepare -- $ph is one %d per id.
		return (int) $wpdb->query( $wpdb->prepare( "DELETE FROM {$wpdb->prefix}eemts_story_comments WHERE story_id IN ({$ph})", ...$ids ) );
	}

	/** GET /stories/{id}/comments */
	public static function handle_list( \WP_REST_Request $request ): \WP_REST_Response {
		[ $ctx, $story, $err ] = self::authorize( (int) $request->get_param( 'id' ) );
		if ( $err ) {
			return $err;
		}
		return new \WP_REST_Response( [ 'success' => true, 'comments' => self::list_for( (int) $story['id'], $ctx ) ], 200 );
	}

	/** POST /stories/{id}/comments: a new thread, or a reply when parentId is set. */
	public static function handle_create( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		[ $ctx, $story, $err ] = self::authorize( (int) $request->get_param( 'id' ) );
		if ( $err ) {
			return $err;
		}
		$body = self::clean_body( $request->get_param( 'body' ) );
		if ( is_string( $body ) && '' === $body ) {
			return new \WP_REST_Response( [ 'error' => 'Write a comment first.', 'field' => 'body' ], 400 );
		}
		if ( null === $body ) {
			return new \WP_REST_Response( [ 'error' => 'Comments can be at most ' . self::MAX_BODY . ' characters.', 'field' => 'body' ], 400 );
		}

		$table     = $wpdb->prefix . 'eemts_story_comments';
		$parent_id = max( 0, (int) $request->get_param( 'parentId' ) );
		$field_key = 'story';
		$quote     = '';
		$occur     = 1;
		$thread    = null;
		if ( $parent_id > 0 ) {
			$thread = $wpdb->get_row( $wpdb->prepare( "SELECT id, story_id, parent_id, author_email FROM {$wpdb->prefix}eemts_story_comments WHERE id = %d LIMIT 1", $parent_id ) );
			if ( ! $thread || (int) $thread->story_id !== (int) $story['id'] || 0 !== (int) $thread->parent_id ) {
				return new \WP_REST_Response( [ 'error' => 'That conversation was not found.' ], 404 );
			}
			$field_key = '';
		} else {
			$fk = strtolower( trim( (string) $request->get_param( 'fieldKey' ) ) );
			if ( '' !== $fk && ! preg_match( self::FIELD_KEY_RX, $fk ) ) {
				return new \WP_REST_Response( [ 'error' => 'Unknown story field.', 'field' => 'fieldKey' ], 400 );
			}
			$field_key = '' !== $fk ? $fk : 'story';
			if ( 'story' !== $field_key ) {
				$quote = trim( sanitize_textarea_field( (string) $request->get_param( 'quote' ) ) );
				if ( '' === $quote ) {
					$field_key = 'story';
				} elseif ( mb_strlen( $quote, 'UTF-8' ) > self::MAX_QUOTE ) {
					$quote = mb_substr( $quote, 0, self::MAX_QUOTE, 'UTF-8' );
				}
				$occur = max( 1, min( 999, (int) ( $request->get_param( 'quoteOccurrence' ) ?: 1 ) ) );
			}
		}

		$now = current_time( 'mysql', true );
		$ok  = $wpdb->insert(
			$table,
			[
				'story_id'         => (int) $story['id'],
				'parent_id'        => $parent_id,
				'field_key'        => $field_key,
				'quote'            => $quote,
				'quote_occurrence' => $occur,
				'body'             => $body,
				'author_email'     => strtolower( (string) $ctx['email'] ),
				'author_name'      => mb_substr( sanitize_text_field( (string) ( $ctx['name'] ?? '' ) ), 0, 150, 'UTF-8' ),
				'created_at'       => $now,
			],
			[ '%d', '%d', '%s', '%s', '%d', '%s', '%s', '%s', '%s' ]
		);
		if ( false === $ok ) {
			return new \WP_REST_Response( [ 'error' => 'The comment could not be saved. Please try again.' ], 500 );
		}
		$new_id = (int) $wpdb->insert_id;
		if ( $parent_id > 0 ) {
			// Replying to a resolved conversation reopens it.
			$wpdb->update( $table, [ 'resolved_at' => null, 'resolved_by' => '' ], [ 'id' => $parent_id ] );
		}

		self::notify( $story, $ctx, $parent_id );

		return new \WP_REST_Response( [ 'success' => true, 'id' => $new_id, 'comments' => self::list_for( (int) $story['id'], $ctx ) ], 200 );
	}

	/** POST /stories/comments/{comment_id}/resolve with resolved: true (resolve) or false (reopen). */
	public static function handle_resolve( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$table = $wpdb->prefix . 'eemts_story_comments';
		$row   = self::comment_row( (int) $request->get_param( 'comment_id' ) );
		if ( ! $row ) {
			return new \WP_REST_Response( [ 'error' => 'Comment not found.' ], 404 );
		}
		[ $ctx, $story, $err ] = self::authorize( (int) $row->story_id );
		if ( $err ) {
			return $err;
		}
		$thread_id = 0 === (int) $row->parent_id ? (int) $row->id : (int) $row->parent_id;
		$resolve   = rest_sanitize_boolean( $request->get_param( 'resolved' ) ?? true );
		$wpdb->update(
			$table,
			$resolve
				? [ 'resolved_at' => current_time( 'mysql', true ), 'resolved_by' => strtolower( (string) $ctx['email'] ) ]
				: [ 'resolved_at' => null, 'resolved_by' => '' ],
			[ 'id' => $thread_id ]
		);
		return new \WP_REST_Response( [ 'success' => true, 'comments' => self::list_for( (int) $story['id'], $ctx ) ], 200 );
	}

	/** POST /stories/comments/{comment_id}/edit: own comment, within 15 minutes. */
	public static function handle_edit( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$row = self::comment_row( (int) $request->get_param( 'comment_id' ) );
		if ( ! $row ) {
			return new \WP_REST_Response( [ 'error' => 'Comment not found.' ], 404 );
		}
		[ $ctx, $story, $err ] = self::authorize( (int) $row->story_id );
		if ( $err ) {
			return $err;
		}
		if ( ! self::is_own_and_recent( $row, $ctx ) ) {
			return new \WP_REST_Response( [ 'error' => 'You can edit your own comment for 15 minutes after writing it.' ], 403 );
		}
		$body = self::clean_body( $request->get_param( 'body' ) );
		if ( null === $body || '' === $body ) {
			return new \WP_REST_Response( [ 'error' => null === $body ? 'Comments can be at most ' . self::MAX_BODY . ' characters.' : 'Write a comment first.', 'field' => 'body' ], 400 );
		}
		$wpdb->update( $wpdb->prefix . 'eemts_story_comments', [ 'body' => $body, 'edited_at' => current_time( 'mysql', true ) ], [ 'id' => (int) $row->id ] );
		return new \WP_REST_Response( [ 'success' => true, 'comments' => self::list_for( (int) $story['id'], $ctx ) ], 200 );
	}

	/** POST /stories/comments/{comment_id}/delete: own comment within 15 minutes and with no replies, or any comment for a System Admin. */
	public static function handle_delete( \WP_REST_Request $request ): \WP_REST_Response {
		global $wpdb;
		$table = $wpdb->prefix . 'eemts_story_comments';
		$row   = self::comment_row( (int) $request->get_param( 'comment_id' ) );
		if ( ! $row ) {
			return new \WP_REST_Response( [ 'error' => 'Comment not found.' ], 404 );
		}
		[ $ctx, $story, $err ] = self::authorize( (int) $row->story_id );
		if ( $err ) {
			return $err;
		}
		$is_admin = ! empty( $ctx['isAdmin'] );
		$replies  = 0 === (int) $row->parent_id ? (int) $wpdb->get_var( $wpdb->prepare( "SELECT COUNT(*) FROM {$wpdb->prefix}eemts_story_comments WHERE parent_id = %d", (int) $row->id ) ) : 0;
		if ( ! $is_admin && ( ! self::is_own_and_recent( $row, $ctx ) || $replies > 0 ) ) {
			return new \WP_REST_Response( [ 'error' => $replies > 0 ? 'A comment with replies can\'t be deleted. Resolve it instead.' : 'You can delete your own comment for 15 minutes after writing it.' ], 403 );
		}
		if ( $replies > 0 ) {
			$wpdb->delete( $table, [ 'parent_id' => (int) $row->id ], [ '%d' ] );
		}
		$wpdb->delete( $table, [ 'id' => (int) $row->id ], [ '%d' ] );
		if ( $is_admin && strtolower( (string) $row->author_email ) !== strtolower( (string) $ctx['email'] ) ) {
			RbacGuard::log_audit( (string) $ctx['email'], (string) $ctx['name'], (string) $ctx['role'], 'DELETE_STORY_COMMENT', "Deleted comment #{$row->id} on story #{$row->story_id}." );
		}
		return new \WP_REST_Response( [ 'success' => true, 'comments' => self::list_for( (int) $story['id'], $ctx ) ], 200 );
	}

	/**
	 * Threads of a story, oldest first, replies nested.
	 *
	 * @param array<string, mixed> $ctx
	 * @return list<array<string, mixed>>
	 */
	public static function list_for( int $story_id, array $ctx ): array {
		global $wpdb;
		$rows = (array) $wpdb->get_results(
			$wpdb->prepare( "SELECT * FROM {$wpdb->prefix}eemts_story_comments WHERE story_id = %d ORDER BY id ASC LIMIT 1000", $story_id )
		);
		$reply_count = [];
		foreach ( $rows as $r ) {
			if ( (int) $r->parent_id > 0 ) {
				$reply_count[ (int) $r->parent_id ] = ( $reply_count[ (int) $r->parent_id ] ?? 0 ) + 1;
			}
		}
		$threads = [];
		$replies = [];
		foreach ( $rows as $r ) {
			$item = self::to_client( $r, $ctx, $reply_count[ (int) $r->id ] ?? 0 );
			if ( 0 === (int) $r->parent_id ) {
				$threads[ (int) $r->id ] = $item + [ 'replies' => [] ];
			} else {
				$replies[] = [ (int) $r->parent_id, $item ];
			}
		}
		foreach ( $replies as [ $pid, $item ] ) {
			if ( isset( $threads[ $pid ] ) ) {
				$threads[ $pid ]['replies'][] = $item;
			}
		}
		return array_values( $threads );
	}

	/**
	 * @param object               $r
	 * @param array<string, mixed> $ctx
	 * @return array<string, mixed>
	 */
	private static function to_client( $r, array $ctx, int $replies ): array {
		$mine     = '' !== (string) $r->author_email && strtolower( (string) $r->author_email ) === strtolower( (string) ( $ctx['email'] ?? '' ) );
		$recent   = $mine && self::is_own_and_recent( $r, $ctx );
		$is_admin = ! empty( $ctx['isAdmin'] );
		return [
			'id'              => (int) $r->id,
			'parentId'        => (int) $r->parent_id,
			'fieldKey'        => (string) $r->field_key,
			'quote'           => (string) ( $r->quote ?? '' ),
			'quoteOccurrence' => (int) $r->quote_occurrence,
			'body'            => (string) $r->body,
			'authorName'      => '' !== trim( (string) $r->author_name ) ? (string) $r->author_name : 'EEMTS user',
			'isMine'          => $mine,
			'createdAt'       => self::iso( (string) $r->created_at ),
			'editedAt'        => self::iso( (string) ( $r->edited_at ?? '' ) ),
			'resolvedAt'      => self::iso( (string) ( $r->resolved_at ?? '' ) ),
			'canEdit'         => $recent,
			'canDelete'       => $is_admin || ( $recent && 0 === $replies ),
		];
	}

	/**
	 * Context, story and access, or the error response.
	 *
	 * @return array{0: array<string, mixed>, 1: array<string, mixed>, 2: \WP_REST_Response|null}
	 */
	private static function authorize( int $story_id ): array {
		$email = SessionManager::get_current_email();
		if ( '' === $email ) {
			return [ [], [], new \WP_REST_Response( [ 'error' => 'Not authenticated.' ], 401 ) ];
		}
		$ctx = RbacGuard::build_context_for_email( $email );
		if ( isset( $ctx['error'] ) ) {
			return [ [], [], new \WP_REST_Response( $ctx, 401 ) ];
		}
		$story = $story_id > 0 ? self::story_row( $story_id ) : null;
		if ( null === $story ) {
			return [ $ctx, [], new \WP_REST_Response( [ 'error' => 'Story not found.' ], 404 ) ];
		}
		if ( ! self::can_comment( $ctx, $story ) ) {
			return [ $ctx, $story, new \WP_REST_Response( [ 'error' => 'Comments on this story are for its national team.' ], 403 ) ];
		}
		return [ $ctx, $story, null ];
	}

	/** @return object|null */
	private static function comment_row( int $comment_id ) {
		global $wpdb;
		if ( $comment_id <= 0 ) {
			return null;
		}
		$row = $wpdb->get_row( $wpdb->prepare( "SELECT * FROM {$wpdb->prefix}eemts_story_comments WHERE id = %d LIMIT 1", $comment_id ) );
		return $row ?: null;
	}

	/**
	 * Plain text, trimmed; '' when empty, null when too long.
	 *
	 * @param mixed $raw
	 */
	private static function clean_body( $raw ): ?string {
		$body = trim( sanitize_textarea_field( is_scalar( $raw ) ? (string) $raw : '' ) );
		return mb_strlen( $body, 'UTF-8' ) > self::MAX_BODY ? null : $body;
	}

	/**
	 * @param object               $row
	 * @param array<string, mixed> $ctx
	 */
	private static function is_own_and_recent( $row, array $ctx ): bool {
		$own = '' !== (string) $row->author_email && strtolower( (string) $row->author_email ) === strtolower( (string) ( $ctx['email'] ?? '' ) );
		$ts  = strtotime( (string) $row->created_at . ' UTC' );
		return $own && false !== $ts && ( time() - $ts ) <= self::EDIT_WINDOW_S;
	}

	private static function iso( string $mysql_utc ): string {
		$mysql_utc = trim( $mysql_utc );
		if ( '' === $mysql_utc || 0 === strpos( $mysql_utc, '0000' ) ) {
			return '';
		}
		return str_replace( ' ', 'T', $mysql_utc ) . 'Z';
	}

	/**
	 * Emails the story's author about a new thread, and the author and the thread's participants about a
	 * reply. Never the commenter, never anyone who may not see the comments, and at most one email per
	 * story per hour per recipient. The email carries no comment text.
	 *
	 * @param array<string, mixed> $story
	 * @param array<string, mixed> $ctx
	 */
	public static function notify( array $story, array $ctx, int $thread_id ): int {
		global $wpdb;
		$me         = strtolower( (string) ( $ctx['email'] ?? '' ) );
		$recipients = [];
		if ( '' !== (string) $story['author_email'] ) {
			$recipients[ (string) $story['author_email'] ] = true;
		}
		if ( $thread_id > 0 ) {
			$people = (array) $wpdb->get_col(
				$wpdb->prepare( "SELECT DISTINCT author_email FROM {$wpdb->prefix}eemts_story_comments WHERE id = %d OR parent_id = %d", $thread_id, $thread_id )
			);
			foreach ( $people as $em ) {
				$em = strtolower( trim( (string) $em ) );
				if ( '' !== $em ) {
					$recipients[ $em ] = true;
				}
			}
		}
		unset( $recipients[ $me ] );
		if ( empty( $recipients ) ) {
			return 0;
		}
		$base = class_exists( '\EEMTS\Pwa\PwaHandler' ) ? PwaHandler::get_portal_url() : home_url( '/' );
		$url  = $base . '#story/' . rawurlencode( (string) $story['record_type'] ) . '/' . rawurlencode( (string) $story['record_code'] ) . '/' . (int) $story['id'];
		$sent = 0;
		foreach ( array_keys( $recipients ) as $to ) {
			if ( ! is_email( $to ) ) {
				continue;
			}
			$key = 'eemts_sc_mail_' . md5( (int) $story['id'] . '|' . $to );
			if ( get_transient( $key ) ) {
				continue;
			}
			$r_ctx = RbacGuard::build_context_for_email( $to );
			if ( ! self::can_comment( $r_ctx, $story ) ) {
				continue;
			}
			set_transient( $key, 1, self::MAIL_THROTTLE );
			$mail = EmailTemplate::build_story_comment_email(
				(string) ( $ctx['name'] ?? 'A colleague' ),
				(string) $story['story_title'],
				(string) $story['host'],
				(string) $story['nation'],
				$url,
				$to === (string) $story['author_email']
			);
			try {
				SmtpMailer::send( $to, $mail['subject'], $mail['html'], false, 'story_comment', $mail['text'] );
				$sent++;
			} catch ( \Throwable $e ) {
				unset( $e );
			}
		}
		return $sent;
	}
}
