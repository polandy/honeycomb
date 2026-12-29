<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\Domain\Store\PairingLists;

/** Answers the given pairing extensions for every user, the defaults when none are given. */
final class FakePairingLists implements PairingLists {
	public function __construct(
		private ?PairingExtensions $extensions = null,
	) {
	}

	#[\Override]
	public function pairing(string $userId): PairingExtensions {
		return $this->extensions ?? PairingExtensions::defaults();
	}
}
