<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Preview;

/** The pixels of a decoded preview, packed 0xRRGGBB, row by row. */
final readonly class PixelGrid {
	/** @param list<int> $rgb */
	public function __construct(
		public int $width,
		public int $height,
		public array $rgb,
	) {
	}
}
