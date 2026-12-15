<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** Finds which copies are exact copies or the same image, without comparing all pairs (DUPLICATES-002, ADR 0097). */
final class DuplicateLinks {
	/** The largest visual hash distance of the same image, in bits of 64. */
	public const int SAME_IMAGE_BITS = 6;
	/** The largest distance when a side has no capture time. */
	public const int WITHOUT_TIME_BITS = 2;
	/** How far two aspect ratios may differ, relative to the larger. */
	public const float ASPECT_TOLERANCE = 0.01;
	/** Eight bands of two hex digits: two hashes within 6 bits agree in at least two whole bands. */
	private const int BANDS = 8;
	private const int BAND_DIGITS = 2;
	/** The bits of a visual hash. */
	private const int BITS = 64;
	/** The hash is read in two halves of 32 bits, each safe in a PHP integer. */
	private const int HALF_DIGITS = 8;

	/**
	 * The leads of the copies that share a content hash with another or lie within the same-image distance of another: those whose facts the gates need.
	 * @param list<DuplicateCopy> $copies
	 * @return list<int>
	 */
	public static function shortlist(array $copies): array {
		$leads = [];
		foreach (self::candidates($copies) as [$a, $b]) {
			$leads[$copies[$a]->lead] = true;
			$leads[$copies[$b]->lead] = true;
		}
		return array_keys($leads);
	}

	/**
	 * The pairs of copies, by index, that are exact copies or pass the gates of the same image.
	 * @param list<DuplicateCopy> $copies
	 * @return list<array{int, int}>
	 */
	public static function of(array $copies): array {
		$links = [];
		foreach (self::candidates($copies) as [$a, $b, $exact]) {
			if ($exact || self::sameImage($copies[$a], $copies[$b])) {
				$links[] = [$a, $b];
			}
		}
		return $links;
	}

	/**
	 * Pairs with the same content hash, and pairs that share a band and lie within the same-image distance; each pair once, the lower index first.
	 * @param list<DuplicateCopy> $copies
	 * @return list<array{int, int, bool}> the indices and whether they are exact copies
	 */
	private static function candidates(array $copies): array {
		$buckets = [];
		foreach ($copies as $index => $copy) {
			if ($copy->sha256 !== null) {
				$buckets['c' . $copy->sha256][] = $index;
			}
			if ($copy->visualHash !== null) {
				for ($band = 0; $band < self::BANDS; $band++) {
					$buckets[$band . substr($copy->visualHash, $band * self::BAND_DIGITS, self::BAND_DIGITS)][] = $index;
				}
			}
		}
		$pairs = [];
		foreach ($buckets as $indices) {
			$count = count($indices);
			for ($i = 0; $i < $count; $i++) {
				for ($j = $i + 1; $j < $count; $j++) {
					$key = $indices[$i] . ':' . $indices[$j];
					if (isset($pairs[$key])) {
						continue;
					}
					$a = $copies[$indices[$i]];
					$b = $copies[$indices[$j]];
					$exact = $a->sha256 !== null && $a->sha256 === $b->sha256;
					if ($exact || self::distance($a, $b) <= self::SAME_IMAGE_BITS) {
						$pairs[$key] = [$indices[$i], $indices[$j], $exact];
					}
				}
			}
		}
		return array_values($pairs);
	}

	/** The gates: no burst frames, a close hash, the same capture time and camera and aspect ratio; without a capture time a closer hash. */
	private static function sameImage(DuplicateCopy $a, DuplicateCopy $b): bool {
		if (!self::aspectAgrees($a->facts, $b->facts) || BurstFrames::apart($a, $b)) {
			return false;
		}
		$distance = self::distance($a, $b);
		if ($a->facts->captureTime === null || $b->facts->captureTime === null) {
			return $distance <= self::WITHOUT_TIME_BITS;
		}
		return $distance <= self::SAME_IMAGE_BITS && $a->facts->captureTime === $b->facts->captureTime && $a->facts->camera === $b->facts->camera;
	}

	/** An unknown side leaves the gate open; a rotated copy has the same ratio. */
	private static function aspectAgrees(CopyFacts $a, CopyFacts $b): bool {
		$first = $a->aspect();
		$second = $b->aspect();
		return $first === null || $second === null || abs($first - $second) <= self::ASPECT_TOLERANCE * max($first, $second);
	}

	/** The bits in which the visual hashes differ; 64 when one is missing. */
	private static function distance(DuplicateCopy $a, DuplicateCopy $b): int {
		if ($a->visualHash === null || $b->visualHash === null) {
			return self::BITS;
		}
		$bits = 0;
		foreach ([0, self::HALF_DIGITS] as $offset) {
			$bits += substr_count(decbin((int)hexdec(substr($a->visualHash, $offset, self::HALF_DIGITS)) ^ (int)hexdec(substr($b->visualHash, $offset, self::HALF_DIGITS))), '1');
		}
		return $bits;
	}
}
