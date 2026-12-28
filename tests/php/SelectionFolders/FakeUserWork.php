<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\UserWork;

/** A user whose run starts after `$quietFor` looks; it never starts without one. */
final class FakeUserWork implements UserWork {
	public function __construct(
		public ?int $quietFor = null,
	) {
	}

	#[\Override]
	public function isWorking(string $userId): bool {
		return $this->quietFor !== null && $this->quietFor-- <= 0;
	}
}
