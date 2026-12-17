<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Unit\Stories;

use Brain\Monkey\Functions;
use EEMTS\Api\RestRoutes;
use EEMTS\Auth\RbacGuard;
use EEMTS\Auth\SessionManager;
use EEMTS\Stories\StoryComments;
use EEMTS\Tests\TestCase;
use PHPUnit\Framework\Attributes\DataProvider;

/**
 * 6.11 (STORIES_MAGAZINE_SPEC §5): story comments belong to the story's national team, the cover
 * story is picked on the server, and starting a Drive import needs edit rights.
 */
final class StoryCommentsTest extends TestCase {

	private const EMAIL = 'nd@example.org';
	private const TOKEN = 'story-comments-token-1';

	protected function setUp(): void {
		parent::setUp();
		$this->stubWordPressBasics();
		$this->stubTransients();
		Functions\stubs(
			[
				'current_time'            => '2026-12-15 10:00:00',
				'sanitize_textarea_field' => static fn ( $s ) => trim( strip_tags( (string) $s ) ),
			]
		);
	}

	private function signIn( array $ctx ): void {
		$_SERVER['HTTP_X_EEMTS_SESSION'] = self::TOKEN;
		self::setPrivateStatic( SessionManager::class, 'email_memo', [ hash( 'sha256', self::TOKEN ) => self::EMAIL ] );
		$ctx += [ 'email' => self::EMAIL, 'name' => 'Nation Director', 'role' => 'National Director', 'userId' => 4 ];
		self::setPrivateStatic( RbacGuard::class, 'context_cache', [ self::EMAIL => $ctx ] );
	}

	/** @return array<string, array{array<string, mixed>, bool}> */
	public static function commenters(): array {
		return [
			'system admin'                      => [ [ 'isAdmin' => true ], true ],
			'the story author (any role)'       => [ [ 'email' => 'author@example.org', 'editableNations' => [] ], true ],
			'National Director'                 => [ [ 'ndNations' => [ 'Kenya' ], 'editableNations' => [ 'Kenya' ] ], true ],
			'National Communications'           => [ [ 'nationalCommsNations' => [ 'Kenya' ], 'editableNations' => [ 'Kenya' ] ], true ],
			'IFW / National Coordinator'        => [ [ 'editableNations' => [ 'Kenya' ] ], true ],
			'communications above the nation'   => [ [ 'isUpperComms' => true, 'isContinentalCommsOrAdmin' => true, 'editableNations' => [ 'Kenya' ] ], true ],
			'LAT user in the story LAT'         => [ [ 'editableNations' => [ 'Kenya' ], 'isZoneScoped' => true, 'allowedZoneIds' => [ 3 ] ], true ],
			'LAT user in another LAT'           => [ [ 'editableNations' => [ 'Kenya' ], 'isZoneScoped' => true, 'allowedZoneIds' => [ 8 ] ], false ],
			'church user in the story church'   => [ [ 'editableNations' => [ 'Kenya' ], 'isChurchScoped' => true, 'allowedChurchIds' => [ 9 ] ], true ],
			'church user in another church'     => [ [ 'editableNations' => [ 'Kenya' ], 'isChurchScoped' => true, 'allowedChurchIds' => [ 2 ] ], false ],
			'regional leader'                   => [ [ 'authRegions' => [ 'East Africa' ], 'editableNations' => [ 'Kenya' ] ], false ],
			'Continental VP'                    => [ [ 'authContinents' => [ 'Africa' ], 'editableNations' => [ 'Kenya' ] ], false ],
			'Continental Admin'                 => [ [ 'isContinentalCommsOrAdmin' => true, 'editableNations' => [ 'Kenya' ] ], false ],
			'Continental HFK Project Manager'   => [ [ 'isContinentalHfkManager' => true, 'editableNations' => [ 'Kenya' ] ], false ],
			'Global leader'                     => [ [ 'isGlobal' => true, 'editableNations' => [ 'Kenya' ] ], false ],
			'viewer without edit rights'        => [ [ 'editableNations' => [] ], false ],
			'another nation\'s team'            => [ [ 'ndNations' => [ 'Uganda' ], 'editableNations' => [ 'Uganda' ] ], false ],
		];
	}

	#[DataProvider( 'commenters' )]
	public function test_only_the_national_team_comments( array $ctx, bool $allowed ): void {
		$ctx     += [ 'email' => 'someone@example.org' ];
		$covered  = 'another nation\'s team' === $this->dataName() ? [ 'Uganda' ] : [ 'Kenya' ];
		$this->assertSame( $allowed, RbacGuard::can_comment_on_story( $ctx, 'Kenya', 3, 9, 'Author@Example.org', $covered ) );
	}

	public function test_nobody_comments_outside_the_nations_they_can_open(): void {
		$this->assertFalse( RbacGuard::can_comment_on_story( [ 'email' => 'author@example.org' ], 'Kenya', 0, 0, 'author@example.org', [ 'Uganda' ] ) );
		$this->assertFalse( RbacGuard::can_comment_on_story( [ 'ndNations' => [ 'Kenya' ] ], '', 0, 0, '', [ 'Kenya' ] ) );
	}

	/** @param array<string, mixed> $over */
	private static function item( int $id, array $over = [] ): array {
		return $over + [
			'id'           => $id,
			'title'        => 'Title',
			'quote'        => 'Quote',
			'consent'      => 'yes',
			'hasVideo'     => false,
			'photoWidth'   => 1600,
			'photoHeight'  => 900,
			'openComments' => 0,
			'isFeatured'   => false,
			'createdAt'    => '2026-12-01 09:00:00',
		];
	}

	public function test_cover_prefers_featured_then_complete_then_fresh_then_newest(): void {
		$now = strtotime( '2026-12-15 00:00:00 UTC' );
		$this->assertSame( [ 'id' => 0, 'photo' => false ], RestRoutes::pick_cover_story( [], $now ) );

		// Newest wins among equals.
		$this->assertSame( 2, RestRoutes::pick_cover_story( [ self::item( 1 ), self::item( 2, [ 'createdAt' => '2026-12-02 09:00:00' ] ) ], $now )['id'] );
		// Featured beats newer.
		$this->assertSame( 1, RestRoutes::pick_cover_story( [ self::item( 1, [ 'isFeatured' => true ] ), self::item( 2, [ 'createdAt' => '2026-12-09 09:00:00' ] ) ], $now )['id'] );
		// Complete (title, quote, real photo) beats newer but incomplete.
		$this->assertSame( 1, RestRoutes::pick_cover_story( [ self::item( 1 ), self::item( 2, [ 'quote' => '', 'createdAt' => '2026-12-09 09:00:00' ] ) ], $now )['id'] );
		// Fresh beats old when both are complete.
		$this->assertSame( 2, RestRoutes::pick_cover_story( [ self::item( 1, [ 'createdAt' => '2026-01-01 09:00:00' ] ), self::item( 2, [ 'createdAt' => '2026-11-01 09:00:00' ] ) ], $now )['id'] );
	}

	public function test_cover_skips_internal_only_and_stories_under_review(): void {
		$now   = strtotime( '2026-12-15 00:00:00 UTC' );
		$items = [
			self::item( 1, [ 'isFeatured' => true, 'consent' => 'no' ] ),
			self::item( 2, [ 'isFeatured' => true, 'openComments' => 2 ] ),
			self::item( 3, [ 'createdAt' => '2026-10-01 09:00:00' ] ),
		];
		$this->assertSame( [ 'id' => 3, 'photo' => true ], RestRoutes::pick_cover_story( $items, $now ) );
		// With no candidate the newest story is the cover, set in type.
		$this->assertSame( [ 'id' => 2, 'photo' => false ], RestRoutes::pick_cover_story( array_slice( $items, 0, 2 ), $now ) );
	}

	public function test_cover_photo_must_be_landscape_and_wide_enough(): void {
		$now = strtotime( '2026-12-15 00:00:00 UTC' );
		$this->assertFalse( RestRoutes::pick_cover_story( [ self::item( 1, [ 'photoWidth' => 880, 'photoHeight' => 495 ] ) ], $now )['photo'] );
		$this->assertFalse( RestRoutes::pick_cover_story( [ self::item( 1, [ 'photoWidth' => 1200, 'photoHeight' => 1600 ] ) ], $now )['photo'] );
		$this->assertTrue( RestRoutes::pick_cover_story( [ self::item( 1, [ 'photoWidth' => 1200, 'photoHeight' => 800 ] ) ], $now )['photo'] );
	}

	public function test_pick_cover_stories_selects_two_distinct_covers_in_rank_order(): void {
		$now   = strtotime( '2026-12-15 00:00:00 UTC' );
		$items = [
			self::item( 10, [ 'createdAt' => '2026-12-01 09:00:00', 'photoWidth' => 800, 'photoHeight' => 600 ] ),
			self::item( 11, [ 'createdAt' => '2026-12-05 09:00:00', 'isFeatured' => true ] ),
			self::item( 12, [ 'createdAt' => '2026-12-10 09:00:00' ] ),
			// Duplicate entry for id 11 must never yield duplicate cover IDs.
			self::item( 11, [ 'createdAt' => '2026-12-05 09:00:00', 'isFeatured' => true ] ),
		];

		$covers = RestRoutes::pick_cover_stories( $items, $now, 2 );
		$this->assertSame(
			[
				[ 'id' => 11, 'photo' => true ],
				[ 'id' => 12, 'photo' => true ],
			],
			$covers
		);
		// Backward-compatible single-cover helper matches the #1 pick.
		$this->assertSame( $covers[0], RestRoutes::pick_cover_story( $items, $now ) );
	}

	public function test_pick_cover_stories_falls_back_to_one_when_only_one_eligible_exists(): void {
		$now   = strtotime( '2026-12-15 00:00:00 UTC' );
		$items = [
			self::item( 1, [ 'isFeatured' => true, 'consent' => 'no', 'createdAt' => '2026-12-12 09:00:00' ] ),
			self::item( 2, [ 'isFeatured' => true, 'openComments' => 1, 'createdAt' => '2026-12-11 09:00:00' ] ),
			self::item( 3, [ 'createdAt' => '2026-12-01 09:00:00' ] ),
		];

		// Slot #2 must NOT promote Internal Only (id 1) or open-comment (id 2) stories.
		$this->assertSame(
			[ [ 'id' => 3, 'photo' => true ] ],
			RestRoutes::pick_cover_stories( $items, $now, 2 )
		);
		$this->assertSame(
			[ 'id' => 3, 'photo' => true ],
			RestRoutes::pick_cover_story( $items, $now )
		);
	}

	public function test_pick_cover_stories_handles_empty_and_all_ineligible_fallbacks(): void {
		$now = strtotime( '2026-12-15 00:00:00 UTC' );
		$this->assertSame( [], RestRoutes::pick_cover_stories( [], $now, 2 ) );
		$this->assertSame( [ 'id' => 0, 'photo' => false ], RestRoutes::pick_cover_story( [], $now ) );

		$ineligible = [
			self::item( 1, [ 'consent' => 'no', 'createdAt' => '2026-12-01 09:00:00' ] ),
			self::item( 2, [ 'openComments' => 3, 'createdAt' => '2026-12-10 09:00:00' ] ),
			self::item( 3, [ 'consent' => 'no', 'createdAt' => '2026-12-05 09:00:00' ] ),
		];
		$this->assertSame(
			[
				[ 'id' => 2, 'photo' => false ],
				[ 'id' => 3, 'photo' => false ],
			],
			RestRoutes::pick_cover_stories( $ineligible, $now, 2 )
		);
		$this->assertSame( [ 'id' => 2, 'photo' => false ], RestRoutes::pick_cover_story( $ineligible, $now ) );
	}

	public function test_comment_writes_have_their_own_rate_limit(): void {
		$this->assertSame( 'story_comment', RestRoutes::rate_limit_rule_for( 'POST', '/eemts/v1/stories/12/comments' ) );
		$this->assertSame( 'story_comment', RestRoutes::rate_limit_rule_for( 'POST', '/eemts/v1/stories/comments/70/resolve' ) );
		$this->assertSame( 'story_comment', RestRoutes::rate_limit_rule_for( 'POST', '/eemts/v1/stories/comments/70/delete' ) );
		$this->assertSame( '', RestRoutes::rate_limit_rule_for( 'GET', '/eemts/v1/stories/12/comments' ) );
	}

	public function test_comment_bodies_are_cleaned_and_capped(): void {
		$this->assertSame( 'Hello', self::callPrivate( StoryComments::class, 'clean_body', '  <b>Hello</b> ' ) );
		$this->assertSame( '', self::callPrivate( StoryComments::class, 'clean_body', [ 'x' ] ) );
		$this->assertNull( self::callPrivate( StoryComments::class, 'clean_body', str_repeat( 'a', StoryComments::MAX_BODY + 1 ) ) );
	}

	public function test_people_edit_their_own_comment_for_fifteen_minutes(): void {
		$row = static fn ( string $email, int $age ): object => (object) [ 'author_email' => $email, 'created_at' => gmdate( 'Y-m-d H:i:s', time() - $age ) ];
		$ctx = [ 'email' => 'Me@Example.org' ];
		$this->assertTrue( self::callPrivate( StoryComments::class, 'is_own_and_recent', $row( 'me@example.org', 60 ), $ctx ) );
		$this->assertFalse( self::callPrivate( StoryComments::class, 'is_own_and_recent', $row( 'me@example.org', StoryComments::EDIT_WINDOW_S + 60 ), $ctx ) );
		$this->assertFalse( self::callPrivate( StoryComments::class, 'is_own_and_recent', $row( 'other@example.org', 60 ), $ctx ) );
		$this->assertFalse( self::callPrivate( StoryComments::class, 'is_own_and_recent', $row( '', 60 ), [ 'email' => '' ] ) );
	}

	public function test_deleting_stories_removes_their_comments(): void {
		$this->assertSame( 0, StoryComments::delete_for_stories( [ 0, -1 ] ) );
		$this->wpdb->on( 'query', '/DELETE FROM wp_eemts_story_comments WHERE story_id IN \(5,9\)/', 4 );
		$this->assertSame( 4, StoryComments::delete_for_stories( [ 5, '9', 5 ] ) );
	}

	public function test_listing_comments_needs_a_session(): void {
		unset( $_SERVER['HTTP_X_EEMTS_SESSION'] );
		self::setPrivateStatic( SessionManager::class, 'email_memo', [] );
		$r = new \WP_REST_Request( 'GET', '/eemts/v1/stories/5/comments' );
		$r->set_param( 'id', 5 );
		$this->assertSame( 401, StoryComments::handle_list( $r )->get_status() );
	}

	private function storyInKenya(): void {
		$this->wpdb->on( 'get_row', '/FROM wp_eemts_stories WHERE id = 5/', [ 'id' => 5, 'record_type' => 'workshop', 'record_code' => 'KEN-WS-001', 'story_title' => 'Revival', 'created_by_email' => 'author@example.org' ] );
		$this->wpdb->on( 'get_row', '/INNER JOIN wp_eemts_nations n ON r.nation_id = n.id WHERE r.code = \'KEN-WS-001\'/', [ 'nation' => 'Kenya', 'zone_id' => 3, 'church_id' => 9, 'host_name' => 'Grace Church' ] );
	}

	public function test_leaders_above_the_nation_cannot_comment_and_nothing_is_written(): void {
		$this->signIn( [ 'authRegions' => [ 'East Africa' ], 'editableNations' => [ 'Kenya' ], 'continentMap' => [ 'Africa' => [ 'East Africa' => [ 'Kenya' ] ] ] ] );
		$this->storyInKenya();
		$r = new \WP_REST_Request( 'POST', '/eemts/v1/stories/5/comments' );
		$r->set_param( 'id', 5 );
		$r->set_param( 'body', 'Lovely story' );
		$res = StoryComments::handle_create( $r );
		$this->assertSame( 403, $res->get_status() );
		$this->assertSame( 'Comments on this story are for its national team.', $res->get_data()['error'] );
		$this->assertSame( [], $this->wpdb->writes() );
	}

	public function test_an_empty_comment_or_unknown_field_is_refused(): void {
		$this->signIn( [ 'ndNations' => [ 'Kenya' ], 'editableNations' => [ 'Kenya' ], 'continentMap' => [ 'Africa' => [ 'East Africa' => [ 'Kenya' ] ] ] ] );
		$this->storyInKenya();
		$r = new \WP_REST_Request( 'POST', '/eemts/v1/stories/5/comments' );
		$r->set_param( 'id', 5 );
		$r->set_param( 'body', '   ' );
		$this->assertSame( 400, StoryComments::handle_create( $r )->get_status() );
		$r->set_param( 'body', 'Check this' );
		$r->set_param( 'fieldKey', 'consent_notes' );
		$res = StoryComments::handle_create( $r );
		$this->assertSame( 400, $res->get_status() );
		$this->assertSame( 'fieldKey', $res->get_data()['field'] );
		$this->assertSame( [], $this->wpdb->writes() );
	}

	public function test_starting_a_drive_import_needs_edit_rights_for_the_nation(): void {
		$this->signIn( [ 'editableNations' => [], 'authRegions' => [ 'East Africa' ] ] );
		$this->wpdb->on( 'get_var', '/SELECT n.name FROM wp_eemts_workshops r/', 'Kenya' );
		$r = new \WP_REST_Request( 'POST', '/eemts/v1/stories/workshop/KEN-WS-001/sync-drive' );
		$r->set_param( 'type', 'workshop' );
		$r->set_param( 'code', 'KEN-WS-001' );
		$res = RestRoutes::handle_sync_story_drive( $r );
		$this->assertSame( 403, $res->get_status() );
		$this->assertSame( 'Only editors of this nation can sync its stories from Google Drive.', $res->get_data()['error'] );
	}
}
