<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests;

/** The keyed digest the ICrypto stubs answer for calculateHMAC, hex or raw. */
final class FakeHmac {
	public static function of(string $message, string $key = 'secret', bool $binary = false): string {
		return hash('sha256', $key . "\0" . $message, $binary);
	}
}
