<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

/** What moving a user's rows from one connection to another moves and skips (IMMICH-003.33). */
final readonly class Adoption {
	public function __construct(
		public int $decisions,
		public int $skipped,
		public int $positions,
	) {
	}
}
