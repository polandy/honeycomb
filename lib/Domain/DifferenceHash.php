<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The difference hash (dHash) of `src/logic/visual-hash.ts`, for hashes the server computes (ADR 0098). */
final class DifferenceHash {
	/** The width of the image a hash is taken from; one column more than bits per row. */
	public const int COLUMNS = 9;
	/** The height of the image a hash is taken from, one row of bits each. */
	public const int ROWS = 8;
	private const int CHANNELS = 3;
	private const int BITS_PER_ROW = self::COLUMNS - 1;

	/**
	 * The 16 hex digits of COLUMNS × ROWS RGB pixels: a bit per pixel brighter than its right neighbour, row by row.
	 * @param list<int> $rgb
	 * @throws \InvalidArgumentException for another number of values
	 */
	public static function of(array $rgb): string {
		$expected = self::COLUMNS * self::ROWS * self::CHANNELS;
		if (count($rgb) !== $expected) {
			throw new \InvalidArgumentException("Expected $expected RGB values, got " . count($rgb));
		}
		$luma = static function (int $column, int $row) use ($rgb): float {
			$at = ($row * self::COLUMNS + $column) * self::CHANNELS;
			return 0.299 * (float)$rgb[$at] + 0.587 * (float)$rgb[$at + 1] + 0.114 * (float)$rgb[$at + 2];
		};
		$hex = '';
		for ($row = 0; $row < self::ROWS; $row++) {
			$bits = 0;
			for ($column = 0; $column < self::BITS_PER_ROW; $column++) {
				$bits = ($bits << 1) | ($luma($column, $row) > $luma($column + 1, $row) ? 1 : 0);
			}
			$hex .= sprintf('%02x', $bits);
		}
		return $hex;
	}
}
