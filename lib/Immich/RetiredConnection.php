<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

/** A connection the sweep found gone from the file for its user, and when it first did (IMMICH-003.32). */
final readonly class RetiredConnection {
	public function __construct(
		public string $connectionId,
		public string $userId,
		public int $retiredAt,
	) {
	}
}
