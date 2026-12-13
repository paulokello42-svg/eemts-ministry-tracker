# Test fixtures

The `*.pem` files here are **throwaway private keys generated only for the unit tests**. They simulate a
user's passkey authenticator (ES256 / P-256 and RS256 / RSA-2048) and an attacker's device, so the
WebAuthn tests can produce real signatures without calling `openssl_pkey_new()`. That call needs an
`openssl.cnf` on Windows.

They protect nothing, are never deployed, and live outside the plugin folder, so they are not in the
release ZIP. Regenerate them at any time with any P-256 / RSA-2048 PEM private keys.
