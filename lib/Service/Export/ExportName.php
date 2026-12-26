<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Export;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\RelativePath;

/** The file name of an exported copy, `.jpg` included; the browser checks and counts by the same rules (EDIT-008). */
final class ExportName {
	public const string EXTENSION = 'jpg';
	private const string ENDING = '.' . self::EXTENSION;
	private const string FORBIDDEN = '/[:*?"<>|]/';
	private const string BAD_EDGE = '/^\.|[. ]$/D';
	/** A counter without leading zeros and short enough to count exactly; `DSC-0412` has none. */
	private const string COUNTER = '/^(.*)-([1-9]\d{0,14})$/Dsu';
	private const int FIRST_COUNTER = 2;

	/**
	 * `$name` itself.
	 * @throws InvalidExportNameException for a name not every storage can hold
	 */
	public static function checked(string $name): string {
		try {
			RelativePath::segment($name);
		} catch (InvalidRequestException $refused) {
			throw new InvalidExportNameException('The name is no file name', 0, $refused);
		}
		$stem = self::stem($name);
		if (!str_ends_with($name, self::ENDING) || trim($stem) === '' || preg_match(self::FORBIDDEN, $stem) === 1 || preg_match(self::BAD_EDGE, $stem) === 1) {
			throw new InvalidExportNameException('The name cannot be used for a copy');
		}
		return $name;
	}

	/**
	 * The name itself, or with the next counter that none of `$taken` has and no RAW is named by, ignoring case; shortened where it would be too long.
	 * @param list<string> $taken
	 * @param list<string> $raws the folded base names of the RAWs around
	 */
	public static function free(string $name, array $taken, array $raws): string {
		$used = array_fill_keys(array_map(self::folded(...), $taken), true);
		$base = self::stem($name);
		$next = self::FIRST_COUNTER;
		if (preg_match(self::COUNTER, $base, $parts) === 1) {
			$base = $parts[1];
			$next = (int)$parts[2] + 1;
		}
		for ($free = $name; isset($used[self::folded($free)]) || self::pairs($free, $raws); $next++) {
			$suffix = "-$next" . self::ENDING;
			$free = mb_strcut($base, 0, RelativePath::MAX_SEGMENT_BYTES - strlen($suffix), 'UTF-8') . $suffix;
		}
		return $free;
	}

	/** Whether the name is in `$taken`, ignoring case. @param list<string> $taken */
	public static function isTaken(string $name, array $taken): bool {
		return in_array(self::folded($name), array_map(self::folded(...), $taken), true);
	}

	/** Whether a copy of the name would pair with one of the RAWs. @param list<string> $raws their folded base names */
	public static function pairs(string $name, array $raws): bool {
		return in_array(self::folded(self::stem($name)), $raws, true);
	}

	private static function stem(string $name): string {
		return substr($name, 0, -strlen(self::ENDING));
	}

	/** A name as it is compared, in the letter case the pairing in the browser compares in. */
	public static function folded(string $name): string {
		return mb_strtolower($name, 'UTF-8');
	}
}
