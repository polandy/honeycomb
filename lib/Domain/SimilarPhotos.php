<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** Which photos look alike to the shown one: a star around it, never chained (DUPLICATES-009, ADR 0123). */
final class SimilarPhotos {
	/** The largest visual hash distance of a similar photo, in bits of 64: the series threshold. */
	public const int BITS = 10;
	/** The longest gap between two capture times of one series, as in the series compare. */
	public const int SERIES_GAP_SECONDS = 30;

	/**
	 * The files of `$hashes` within `BITS` of `$shown`, with their distance.
	 * @param array<int, string> $hashes the visual hashes by file id
	 * @return array<int, int> the distance by file id
	 */
	public static function of(string $shown, array $hashes): array {
		$halves = VisualHash::halves($shown);
		$close = [];
		foreach ($hashes as $fileId => $hash) {
			$bits = VisualHash::halvesApart($halves, VisualHash::halves($hash));
			if ($bits <= self::BITS) {
				$close[$fileId] = $bits;
			}
		}
		return $close;
	}

	/**
	 * `$close` with the closest first, then by file id.
	 * @param array<int, int> $close the distance by file id
	 * @return array<int, int>
	 */
	public static function sorted(array $close): array {
		uksort($close, static fn (int $a, int $b): int => [$close[$a], $a] <=> [$close[$b], $b]);
		return $close;
	}

	/** The seconds from the shown photo's capture time to the other's, null when either has none. */
	public static function offset(?int $shown, ?int $other): ?int {
		return $shown === null || $other === null ? null : $other - $shown;
	}

	/** Whether two photos belong to one series by time: the same camera and capture times at most `SERIES_GAP_SECONDS` apart. */
	public static function series(?string $shownCamera, ?string $camera, ?int $offset): bool {
		return $offset !== null && $shownCamera !== null && $shownCamera === $camera && abs($offset) <= self::SERIES_GAP_SECONDS;
	}
}
