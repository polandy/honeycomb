<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** How much of PHP's memory limit is left for a photo; exceeding the limit ends the process and cannot be caught. */
final readonly class MemoryRoom {
	/** Kept free for the work around the photo, such as the write of its hash. */
	private const int RESERVE_BYTES = 33_554_432;

	/** @param ?int $limit the memory limit in bytes, null for the one PHP runs with */
	public function __construct(
		private int $reserve = self::RESERVE_BYTES,
		private ?int $limit = null,
	) {
	}

	/** The bytes left below the limit and the reserve; negative when even the reserve is in use. */
	public function bytes(): int {
		return ($this->limit ?? self::limit(ini_get('memory_limit'))) - memory_get_usage() - $this->reserve;
	}

	/** The bytes of a `memory_limit` setting; one of no limit is the largest number. */
	public static function limit(string $setting): int {
		$bytes = $setting === '' ? 0 : ini_parse_quantity($setting);
		return $bytes < 0 ? PHP_INT_MAX : $bytes;
	}
}
