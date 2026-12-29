<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

use OCA\Honeycomb\Domain\PairingExtensions;

/** The file extensions a user's pictures pair by (LISTING-002). */
interface PairingLists {
	/** The user's pairing extension lists, the defaults when the stored ones are unset or invalid. */
	public function pairing(string $userId): PairingExtensions;
}
