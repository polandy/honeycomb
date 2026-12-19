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
	/** Eight bands of two hex digits: two hashes within 6 bits agree in at least two whole bands, so the index keys on each pair of bands. */
	private const int BANDS = 8;
	private const int BAND_BITS = 8;
	private const int BAND_MASK = 0xff;
	/** The bits of a visual hash. */
	private const int BITS = 64;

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
	 * How many pairs the index hands to the distance check: a few per copy for random hashes, the guard against comparing all pairs.
	 * @param list<DuplicateCopy> $copies
	 */
	public static function compared(array $copies): int {
		return self::scan($copies)[1];
	}

	/**
	 * The indices of the copies linked to the copy at `$start`, directly or through another, by content hash or within the same-image distance; `$start` included, in order.
	 * @param list<DuplicateCopy> $copies
	 * @return list<int>
	 */
	public static function reach(array $copies, int $start): array {
		return self::walk($copies, $start)[0];
	}

	/**
	 * How many copies `reach()` compares: each copy once per copy it reaches, the guard that one photo's look-up stays linear.
	 * @param list<DuplicateCopy> $copies
	 */
	public static function reachCompared(array $copies, int $start): int {
		return self::walk($copies, $start)[1];
	}

	/**
	 * A breadth-first walk from `$start` over the candidate links, comparing every unreached copy to each reached one.
	 * @param list<DuplicateCopy> $copies
	 * @return array{list<int>, int}
	 */
	private static function walk(array $copies, int $start): array {
		$halves = array_map(static fn (DuplicateCopy $copy): ?array => $copy->visualHash === null ? null : VisualHash::halves($copy->visualHash), $copies);
		$reached = [$start => true];
		$queue = [$start];
		$compared = 0;
		while ($queue !== []) {
			$at = array_shift($queue);
			foreach ($copies as $index => $copy) {
				if (isset($reached[$index])) {
					continue;
				}
				$compared++;
				$exact = $copies[$at]->sha256 !== null && $copies[$at]->sha256 === $copy->sha256;
				[$from, $to] = [$halves[$at], $halves[$index]];
				if ($exact || ($from !== null && $to !== null && VisualHash::halvesApart($from, $to) <= self::SAME_IMAGE_BITS)) {
					$reached[$index] = true;
					$queue[] = $index;
				}
			}
		}
		$indices = array_keys($reached);
		sort($indices);
		return [$indices, $compared];
	}

	/**
	 * Pairs with the same content hash, and pairs that share two bands and lie within the same-image distance; each pair once, the lower index first.
	 * @param list<DuplicateCopy> $copies
	 * @return list<array{int, int, bool}> the indices and whether they are exact copies
	 */
	private static function candidates(array $copies): array {
		return self::scan($copies)[0];
	}

	/**
	 * The candidates and how many pairs the runs of a content hash or of two whole bands handed to the check.
	 * @param list<DuplicateCopy> $copies
	 * @return array{list<array{int, int, bool}>, int}
	 */
	private static function scan(array $copies): array {
		$candidates = [];
		$compared = 0;
		$shas = array_filter(array_map(static fn (DuplicateCopy $copy): ?string => $copy->sha256, $copies), is_string(...));
		$compared += self::runs($shas, static function (int $a, int $b) use (&$candidates): void {
			$candidates[] = [$a, $b, true];
		});
		$halves = array_map(VisualHash::halves(...), array_filter(array_map(static fn (DuplicateCopy $copy): ?string => $copy->visualHash, $copies), is_string(...)));
		for ($first = 0; $first < self::BANDS; $first++) {
			for ($second = $first + 1; $second < self::BANDS; $second++) {
				$keys = array_map(static fn (array $hash): int => self::band($hash, $first) << self::BAND_BITS | self::band($hash, $second), $halves);
				$compared += self::runs($keys, static function (int $a, int $b) use (&$candidates, $copies, $halves, $first, $second): void {
					// A pair within the distance shares several pairs of bands: it counts in the first, and an exact pair only as exact.
					if (VisualHash::halvesApart($halves[$a], $halves[$b]) <= self::SAME_IMAGE_BITS
						&& ($copies[$a]->sha256 === null || $copies[$a]->sha256 !== $copies[$b]->sha256)
						&& self::firstSharedBands($halves[$a], $halves[$b]) === [$first, $second]) {
						$candidates[] = [$a, $b, false];
					}
				});
			}
		}
		return [$candidates, $compared];
	}

	/**
	 * Calls `$each` for every two indices of an equal key, the lower first, and answers how many pairs that were.
	 * @param array<int, int|string> $keys by copy index
	 * @param callable(int, int): void $each
	 */
	private static function runs(array $keys, callable $each): int {
		asort($keys);
		$runs = [];
		$run = -1;
		$previous = null;
		foreach ($keys as $index => $key) {
			if ($key !== $previous) {
				$run++;
				$previous = $key;
			}
			$runs[$run][] = $index;
		}
		$pairs = 0;
		foreach ($runs as $run) {
			sort($run);
			$count = count($run);
			for ($i = 0; $i < $count; $i++) {
				for ($j = $i + 1; $j < $count; $j++) {
					$each($run[$i], $run[$j]);
				}
			}
			$pairs += intdiv($count * ($count - 1), 2);
		}
		return $pairs;
	}

	/**
	 * The band `$band` of a hash as two halves, 0 the highest.
	 * @param array{int, int} $hash
	 */
	private static function band(array $hash, int $band): int {
		$half = self::BANDS / 2;
		return $hash[intdiv($band, $half)] >> (self::BAND_BITS * ($half - 1 - $band % $half)) & self::BAND_MASK;
	}

	/**
	 * The first two bands in which two hashes, each as two halves, agree; fewer when they agree in fewer.
	 * @param array{int, int} $a
	 * @param array{int, int} $b
	 * @return list<int>
	 */
	private static function firstSharedBands(array $a, array $b): array {
		$shared = [];
		for ($band = 0; $band < self::BANDS && count($shared) < 2; $band++) {
			if (self::band($a, $band) === self::band($b, $band)) {
				$shared[] = $band;
			}
		}
		return $shared;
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
		return VisualHash::bitsApart($a->visualHash, $b->visualHash);
	}
}
