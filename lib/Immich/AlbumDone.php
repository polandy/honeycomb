<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Immich;

/** When the user marked an album done and how many assets it held then (IMMICH-005.12). */
final readonly class AlbumDone {
	public function __construct(
		public int $at,
		public int $assets,
	) {
	}

	/** @return array{at: int, assets: int} */
	public function toArray(): array {
		return ['at' => $this->at, 'assets' => $this->assets];
	}
}
