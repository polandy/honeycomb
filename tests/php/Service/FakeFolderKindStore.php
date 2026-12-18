<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Domain\FolderKind;
use OCA\Honeycomb\Domain\Store\FolderKindStore;

/** The folder-kind overrides in memory, by user and folder id. */
final class FakeFolderKindStore implements FolderKindStore {
	/** @var array<string, array<int, FolderKind>> */
	public array $rows = [];
	/** @var int How many times the overrides were read. */
	public int $overrideCalls = 0;

	#[\Override]
	public function overrides(string $userId): array {
		$this->overrideCalls++;
		return $this->rows[$userId] ?? [];
	}

	#[\Override]
	public function set(string $userId, int $folderId, FolderKind $kind): void {
		$this->rows[$userId][$folderId] = $kind;
	}

	#[\Override]
	public function remove(string $userId, int $folderId): void {
		unset($this->rows[$userId][$folderId]);
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		unset($this->rows[$userId]);
	}
}
