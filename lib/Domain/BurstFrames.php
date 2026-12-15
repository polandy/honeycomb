<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** Tells two frames of a burst apart by their sub-second capture time or their camera counter (DUPLICATES-002). */
final class BurstFrames {
	/** A camera counter at the start of a base name: an optional `_`, letters and an optional `_` or `-`, then digits. */
	private const string COUNTER = '/^(_?[A-Za-z]+[_-]?)(\d+)/';

	/** Whether the leads of `$a` and `$b` are different frames: both sub-seconds or both counters known and different. */
	public static function apart(DuplicateCopy $a, DuplicateCopy $b): bool {
		$first = self::fraction($a->facts->subSec);
		$second = self::fraction($b->facts->subSec);
		if ($first !== null && $second !== null && $first !== $second) {
			return true;
		}
		$firstCounter = self::counter($a->files[0]['name']);
		$secondCounter = self::counter($b->files[0]['name']);
		return $firstCounter !== null && $secondCounter !== null && $firstCounter[0] === $secondCounter[0] && $firstCounter[1] !== $secondCounter[1];
	}

	/** The sub-second as the digits of a decimal fraction without trailing zeros, null when it is no number. */
	private static function fraction(?string $subSec): ?string {
		$digits = trim($subSec ?? '');
		return ctype_digit($digits) ? rtrim($digits, '0') : null;
	}

	/**
	 * The lower-case prefix and the number of the counter that starts the base name of `$name`, null without one.
	 * @return ?array{string, string}
	 */
	private static function counter(string $name): ?array {
		if (preg_match(self::COUNTER, pathinfo($name, PATHINFO_FILENAME), $match) !== 1) {
			return null;
		}
		return [strtolower($match[1]), ltrim($match[2], '0')];
	}
}
