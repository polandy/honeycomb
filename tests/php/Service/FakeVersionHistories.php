<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Domain\KeptReason;
use OCA\Honeycomb\Domain\Store\VersionHistories;
use OCP\Files\File;

/** Answers the reasons of `$reasons` and records which files were read from the cache or afresh. */
final class FakeVersionHistories implements VersionHistories {
	/** @var list<int> */
	public array $listed = [];
	/** @var list<int> */
	public array $fresh = [];

	/** @param array<int, KeptReason> $reasons by file id */
	public function __construct(
		public array $reasons = [],
	) {
	}

	#[\Override]
	public function listed(File $file): ?KeptReason {
		$this->listed[] = $file->getId();
		return $this->reasons[$file->getId()] ?? null;
	}

	#[\Override]
	public function fresh(File $file): ?KeptReason {
		$this->fresh[] = $file->getId();
		return $this->reasons[$file->getId()] ?? null;
	}
}
