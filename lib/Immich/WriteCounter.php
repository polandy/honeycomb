<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

/** Counts what a write wrote to Immich in the statistics (STATS-001.89). */
interface WriteCounter {
	/** @param list<array{change: AssetChange, before: ?WrittenState, after: WrittenState}> $written the assets the write wrote, each with the state last written before */
	public function count(string $userId, array $written): void;
}
