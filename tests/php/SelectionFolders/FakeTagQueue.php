<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\QueuedPhoto;
use OCA\Honeycomb\SelectionFolders\TagFailure;
use OCA\Honeycomb\SelectionFolders\TagQueue;

/** The photos of the tag runs in memory, as `TagQueueMapper` keeps them. */
final class FakeTagQueue implements TagQueue {
	/** @var array<string, array{runId: string, removing: bool, photos: array<int, array{photo: QueuedPhoto, state: string, reason: ?TagFailure, path: string}>}> by user */
	public array $runs = [];
	/** What the next settling throws, as a process that dies right after the write leaves it. */
	public ?\Throwable $settleFailure = null;

	#[\Override]
	public function forgetUser(string $userId): void {
		unset($this->runs[$userId]);
	}

	#[\Override]
	public function fill(string $userId, string $runId, bool $removing, array $photos): void {
		$rows = [];
		foreach ($photos as $index => $photo) {
			$rows[$index + 1] = ['photo' => new QueuedPhoto($photo->folderId, $photo->fileId, $photo->tags, $index + 1), 'state' => 'waiting', 'reason' => null, 'path' => ''];
		}
		$this->runs[$userId] = ['runId' => $runId, 'removing' => $removing, 'photos' => $rows];
	}

	#[\Override]
	public function next(string $userId, string $runId, int $limit): array {
		return $this->photos($userId, $runId, ['waiting'], $limit);
	}

	#[\Override]
	public function unended(string $userId, string $runId, int $limit): array {
		return $this->photos($userId, $runId, ['waiting', 'left'], $limit);
	}

	#[\Override]
	public function settle(string $userId, int $id, ?TagFailure $failure = null, string $path = ''): void {
		[$broken, $this->settleFailure] = [$this->settleFailure, null];
		if ($broken !== null) {
			throw $broken;
		}
		if (isset($this->runs[$userId]['photos'][$id])) {
			$this->runs[$userId]['photos'][$id] = ['photo' => $this->runs[$userId]['photos'][$id]['photo'], 'state' => $failure === null ? 'done' : 'failed', 'reason' => $failure, 'path' => $path];
		}
	}

	#[\Override]
	public function tally(string $userId, string $runId): ?array {
		$rows = $this->rows($userId, $runId);
		$count = static fn (string $state): int => count(array_filter($rows, static fn (array $row): bool => $row['state'] === $state));
		return $rows === [] ? null : ['removing' => $this->runs[$userId]['removing'], 'total' => count($rows), 'done' => $count('done'), 'failed' => $count('failed'), 'left' => $count('left')];
	}

	#[\Override]
	public function failed(string $userId, string $runId): array {
		$failed = array_filter($this->rows($userId, $runId), static fn (array $row): bool => $row['state'] === 'failed');
		return array_values(array_map(static fn (array $row): array => ['fileId' => $row['photo']->fileId, 'path' => $row['path'], 'reason' => $row['reason']->value ?? ''], $failed));
	}

	#[\Override]
	public function retry(string $userId, string $runId): bool {
		$tried = array_filter($this->rows($userId, $runId), static fn (array $row): bool => $row['state'] === 'failed' && $row['reason'] !== TagFailure::Missing);
		foreach ($tried === [] ? [] : $this->rows($userId, $runId) as $id => $row) {
			$row['state'] = match (true) {
				isset($tried[$id]) => 'waiting',
				$row['state'] === 'waiting' => 'left',
				default => $row['state'],
			};
			$this->runs[$userId]['photos'][$id] = $row;
		}
		return $tried !== [];
	}

	/** @return array<int, array{photo: QueuedPhoto, state: string, reason: ?TagFailure, path: string}> */
	private function rows(string $userId, string $runId): array {
		return ($this->runs[$userId]['runId'] ?? null) === $runId ? $this->runs[$userId]['photos'] : [];
	}

	/**
	 * @param list<string> $states
	 * @return list<QueuedPhoto>
	 */
	private function photos(string $userId, string $runId, array $states, int $limit): array {
		$found = array_filter($this->rows($userId, $runId), static fn (array $row): bool => in_array($row['state'], $states, true));
		return array_slice(array_column($found, 'photo'), 0, $limit);
	}
}
