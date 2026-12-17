<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\VisualHash;

/** Tells several EXIF candidates apart by the stored visual hash; it never finds an original on its own (SELFOLDERS-002.27, ADR 0117). */
final class VisualTieBreak {
	/** The visual hash method the tie-break reads: the dHash of ADR 0024 and 0097. */
	public const int METHOD = 1;
	/** The farthest the nearest candidate may be from the copy, in bits of 64. */
	public const int MAX_DISTANCE = 6;
	/** How many bits farther every other candidate must be than the nearest. */
	public const int MIN_GAP = 3;

	/**
	 * The candidate the copy's hash sets clearly apart; null when a hash is missing, fewer than two candidates are given, or none is clear.
	 * @param array<int, ?string> $candidates each candidate's hash by picture id
	 */
	public static function pick(?string $copy, array $candidates): ?int {
		if ($copy === null || count($candidates) < 2 || in_array(null, $candidates, true)) {
			return null;
		}
		$distances = array_map(static fn (string $hash): int => VisualHash::bitsApart($copy, $hash), $candidates);
		asort($distances);
		[$best, $second] = array_values($distances);
		return $best <= self::MAX_DISTANCE && $second >= $best + self::MIN_GAP ? array_key_first($distances) : null;
	}
}
