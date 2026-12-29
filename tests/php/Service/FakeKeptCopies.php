<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Domain\DuplicateCopy;
use OCA\Honeycomb\Domain\KeptReason;
use OCA\Honeycomb\Domain\Store\KeptCopies;
use OCP\IUser;

/** Keeps the copies of `$reasons` and records the leads asked about. */
final class FakeKeptCopies implements KeptCopies {
	/** @var list<list<int>> */
	public array $asked = [];

	/** @param array<int, KeptReason> $reasons by lead */
	public function __construct(
		public array $reasons = [],
	) {
	}

	#[\Override]
	public function of(IUser $user, array $copies): array {
		$leads = array_map(static fn (DuplicateCopy $copy): int => $copy->lead, $copies);
		$this->asked[] = $leads;
		return array_intersect_key($this->reasons, array_flip($leads));
	}
}
