<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The 64-bit dHash of `src/logic/visual-hash.ts`, taken from an image of any size reduced by area average (ADR 0097). */
final class DifferenceHash {
	/** The width the image is reduced to; one column more than bits per row. */
	public const int COLUMNS = 9;
	/** The height the image is reduced to, one row of bits each. */
	public const int ROWS = 8;
	/** The method number of this hash, `VISUAL_HASH_METHOD` in the browser (ADR 0046). */
	public const int METHOD = 1;
	/** Rec. 601 luma weights, as the browser uses them. */
	private const float RED = 0.299;
	private const float GREEN = 0.587;
	private const float BLUE = 0.114;
	private const int CHANNEL = 0xff;
	private const int DIGITS = 16;

	/**
	 * The hash as 16 lower-case hex digits: a bit per cell brighter than its right neighbour, row by row.
	 * @param list<int> $rgb packed 0xRRGGBB pixels, row by row
	 * @throws \InvalidArgumentException when the pixels do not fill `$width` × `$height`
	 */
	public static function of(int $width, int $height, array $rgb): string {
		$cells = self::cells($width, $height, $rgb);
		$bits = '';
		for ($row = 0; $row < self::ROWS; $row++) {
			for ($column = 0; $column < self::COLUMNS - 1; $column++) {
				$at = $row * self::COLUMNS + $column;
				$bits .= $cells[$at] > $cells[$at + 1] ? '1' : '0';
			}
		}
		$hex = '';
		foreach (str_split($bits, 4) as $nibble) {
			$hex .= dechex((int)bindec($nibble));
		}
		return str_pad($hex, self::DIGITS, '0', STR_PAD_LEFT);
	}

	/**
	 * The luma of each of the 9 × 8 cells, row by row: each channel averaged over the pixel area the cell covers and rounded, as a canvas stores it.
	 * @param list<int> $rgb packed 0xRRGGBB pixels, row by row
	 * @return list<float>
	 * @throws \InvalidArgumentException when the pixels do not fill `$width` × `$height`
	 */
	public static function cells(int $width, int $height, array $rgb): array {
		if ($width < 1 || $height < 1 || count($rgb) !== $width * $height) {
			throw new \InvalidArgumentException("Expected $width × $height pixels, got " . count($rgb));
		}
		$across = self::spans($width, self::COLUMNS);
		$down = self::spans($height, self::ROWS);
		$cells = [];
		foreach ($down as $rows) {
			foreach ($across as $columns) {
				$cells[] = self::luma($rgb, $width, $rows, $columns);
			}
		}
		return $cells;
	}

	/**
	 * For each of `$cells` cells, the pixels it covers with the share of each.
	 * @return list<array<int, float>> pixel index to the covered part of it
	 */
	private static function spans(int $pixels, int $cells): array {
		$size = (float)$pixels / (float)$cells;
		$spans = [];
		for ($cell = 0; $cell < $cells; $cell++) {
			$start = (float)$cell * $size;
			$end = $start + $size;
			$span = [];
			for ($pixel = (int)floor($start); $pixel < $end && $pixel < $pixels; $pixel++) {
				$span[$pixel] = min($end, (float)($pixel + 1)) - max($start, (float)$pixel);
			}
			$spans[] = $span;
		}
		return $spans;
	}

	/**
	 * @param list<int> $rgb
	 * @param array<int, float> $rows
	 * @param array<int, float> $columns
	 */
	private static function luma(array $rgb, int $width, array $rows, array $columns): float {
		$red = $green = $blue = $area = 0.0;
		foreach ($rows as $y => $high) {
			foreach ($columns as $x => $wide) {
				$weight = $high * $wide;
				$pixel = $rgb[$y * $width + $x];
				$red += (float)(($pixel >> 16) & self::CHANNEL) * $weight;
				$green += (float)(($pixel >> 8) & self::CHANNEL) * $weight;
				$blue += (float)($pixel & self::CHANNEL) * $weight;
				$area += $weight;
			}
		}
		return self::RED * round($red / $area) + self::GREEN * round($green / $area) + self::BLUE * round($blue / $area);
	}
}
