<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Hash;

use OCA\Honeycomb\Domain\DifferenceHash;
use OCA\Honeycomb\Service\Hash\PreviewPixels;
use OCP\IUser;

/** Grey pixels for every file, recording the file ids loaded and moving a clock on per photo. */
final class FakePreviewPixels implements PreviewPixels {
	/** @var list<int> */
	public array $loaded = [];

	public function __construct(
		private \Closure $tick,
	) {
	}

	#[\Override]
	public function of(IUser $user, int $fileId): array {
		$this->loaded[] = $fileId;
		($this->tick)();
		return array_fill(0, DifferenceHash::COLUMNS * DifferenceHash::ROWS * 3, 128);
	}
}
