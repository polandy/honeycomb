<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Domain\CleanupEntry;
use OCA\Honeycomb\Domain\CleanupState;
use OCA\Honeycomb\Domain\Store\CleanupLogStore;

/** The cleanup log in memory, by user, with ids in the order stored. */
final class FakeCleanupLogStore implements CleanupLogStore {
	/** @var array<string, list<CleanupEntry>> */
	public array $rows = [];
	private int $nextId = 1;

	#[\Override]
	public function record(string $userId, array $entries): void {
		foreach ($entries as $entry) {
			$this->rows[$userId][] = new CleanupEntry($entry->runId, $entry->leadId, $entry->fileId, $entry->folderId, $entry->folder, $entry->bytes, $entry->recordedAt, $entry->state, $this->nextId++);
		}
	}

	#[\Override]
	public function run(string $userId, string $runId): array {
		return array_values(array_filter($this->rows[$userId] ?? [], static fn (CleanupEntry $entry): bool => $entry->runId === $runId));
	}

	#[\Override]
	public function since(string $userId, int $since): array {
		$entries = array_values(array_filter($this->rows[$userId] ?? [], static fn (CleanupEntry $entry): bool => $entry->recordedAt >= $since));
		usort($entries, static fn (CleanupEntry $a, CleanupEntry $b): int => [$b->recordedAt, $a->id] <=> [$a->recordedAt, $b->id]);
		return $entries;
	}

	#[\Override]
	public function mark(string $userId, array $ids, CleanupState $state): void {
		$this->rows[$userId] = array_map(static fn (CleanupEntry $entry): CleanupEntry => in_array($entry->id, $ids, true)
			? new CleanupEntry($entry->runId, $entry->leadId, $entry->fileId, $entry->folderId, $entry->folder, $entry->bytes, $entry->recordedAt, $state, $entry->id)
			: $entry, $this->rows[$userId] ?? []);
	}

	#[\Override]
	public function forgetBefore(string $userId, int $before): void {
		$this->rows[$userId] = array_values(array_filter($this->rows[$userId] ?? [], static fn (CleanupEntry $entry): bool => $entry->recordedAt >= $before));
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		unset($this->rows[$userId]);
	}
}
