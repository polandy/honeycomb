<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** Tells two frames of a burst apart by their sub-second capture time or their camera counter (DUPLICATES-002). */
final class BurstFrames {
	/** A camera counter anywhere in a base name: a word of a letter, then letters or digits and an optional `_` or `-`, ending in digits. */
	private const string COUNTER = '/(?<![A-Za-z0-9])([A-Za-z][A-Za-z0-9]*?[_-]?)(\d+)(?![A-Za-z0-9])/';

	/** Whether the leads of `$a` and `$b` are different frames: both sub-seconds known and different, or a counter prefix in both names with different numbers. */
	public static function apart(DuplicateCopy $a, DuplicateCopy $b): bool {
		$first = self::fraction($a->facts->subSec);
		$second = self::fraction($b->facts->subSec);
		if ($first !== null && $second !== null && $first !== $second) {
			return true;
		}
		$secondCounters = self::counters($b->files[0]['name']);
		foreach (self::counters($a->files[0]['name']) as $prefix => $number) {
			if (isset($secondCounters[$prefix]) && $secondCounters[$prefix] !== $number) {
				return true;
			}
		}
		return false;
	}

	/** The sub-second as the digits of a decimal fraction without trailing zeros, null when it is no number. */
	private static function fraction(?string $subSec): ?string {
		$digits = trim($subSec ?? '');
		return ctype_digit($digits) ? rtrim($digits, '0') : null;
	}

	/**
	 * The number of the last counter per lower-case prefix in the base name of `$name`, without leading zeros.
	 * @return array<string, string>
	 */
	private static function counters(string $name): array {
		preg_match_all(self::COUNTER, pathinfo($name, PATHINFO_FILENAME), $matches, PREG_SET_ORDER);
		$counters = [];
		foreach ($matches as $match) {
			$counters[strtolower($match[1])] = ltrim($match[2], '0');
		}
		return $counters;
	}
}
