<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Hash;

use OCA\Honeycomb\Domain\DifferenceHash;
use OCP\IImage;

/**
 * Reduces a decoded preview to the hash's grid by an area average of each cell (ADR 0098).
 * @psalm-suppress MissingExtensionRequirement Nextcloud itself requires gd.
 */
final class GridPixels {
	private const int CHANNELS = 3;
	private const int BYTE = 0xff;

	/**
	 * The average RGB of each grid cell, row by row, rounded.
	 * @return list<int>
	 * @throws PreviewNotDecodableException when the image holds no pixels
	 */
	public static function of(IImage $image): array {
		/** @psalm-suppress UndefinedClass `GdImage` is unknown where PHP runs without gd. */
		$gd = $image->resource();
		/** @psalm-suppress UndefinedClass */
		if (!$gd instanceof \GdImage) {
			throw new PreviewNotDecodableException('The preview holds no pixels');
		}
		imagepalettetotruecolor($gd);
		$width = imagesx($gd);
		$height = imagesy($gd);
		$columns = self::shares($width, DifferenceHash::COLUMNS);
		$rows = self::shares($height, DifferenceHash::ROWS);
		$sums = array_fill(0, DifferenceHash::COLUMNS * DifferenceHash::ROWS * self::CHANNELS, 0.0);
		for ($y = 0; $y < $height; $y++) {
			for ($x = 0; $x < $width; $x++) {
				$colour = (int)imagecolorat($gd, $x, $y);
				$channels = [($colour >> 16) & self::BYTE, ($colour >> 8) & self::BYTE, $colour & self::BYTE];
				foreach ($rows[$y] as $row => $rowShare) {
					foreach ($columns[$x] as $column => $columnShare) {
						$at = ($row * DifferenceHash::COLUMNS + $column) * self::CHANNELS;
						$share = $rowShare * $columnShare;
						for ($channel = 0; $channel < self::CHANNELS; $channel++) {
							$sums[$at + $channel] += (float)$channels[$channel] * $share;
						}
					}
				}
			}
		}
		$cellArea = ((float)$width / (float)DifferenceHash::COLUMNS) * ((float)$height / (float)DifferenceHash::ROWS);
		return array_values(array_map(static fn (float $sum): int => (int)round($sum / $cellArea), $sums));
	}

	/**
	 * For each of `$pixels` source pixels, the cells it falls into and how much of it each covers.
	 * @return list<array<int, float>>
	 */
	private static function shares(int $pixels, int $cells): array {
		$size = (float)$pixels / (float)$cells;
		$shares = [];
		for ($pixel = 0; $pixel < $pixels; $pixel++) {
			$parts = [];
			$start = (float)$pixel;
			for ($cell = (int)floor($start / $size); $cell < $cells && (float)$cell * $size < $start + 1.0; $cell++) {
				$parts[$cell] = min($start + 1.0, (float)($cell + 1) * $size) - max($start, (float)$cell * $size);
			}
			$shares[] = $parts;
		}
		return $shares;
	}
}
