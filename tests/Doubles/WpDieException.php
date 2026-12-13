<?php
declare( strict_types=1 );

namespace EEMTS\Tests\Doubles;

/**
 * Thrown by the test double for wp_die(). Real wp_die() ends the request; throwing lets a test
 * observe that the request was stopped and that nothing ran afterwards.
 */
final class WpDieException extends \RuntimeException {
}
