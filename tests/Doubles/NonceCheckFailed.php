<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Doubles;

/**
 * Thrown by the test double for check_admin_referer() / check_ajax_referer() when the nonce is
 * invalid. Real core calls wp_nonce_ays() and dies, so the handler must not continue.
 */
final class NonceCheckFailed extends \RuntimeException {
}
