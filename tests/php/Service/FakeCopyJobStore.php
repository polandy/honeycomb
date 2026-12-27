<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Domain\Copy\CopyItem;
use OCA\Honeycomb\Domain\Copy\CopyJob;
use OCA\Honeycomb\Domain\Copy\CopyJobState;
use OCA\Honeycomb\Domain\Store\CopyJobStore;

/** Keeps copy jobs and their photos in memory, with the store's conditional state and lease updates. */
final class FakeCopyJobStore implements CopyJobStore {
	/** @var array<int, CopyJob> */
	public array $jobs = [];
	/** @var array<int, CopyItem> by item id */
	public array $items = [];
	/** @var list<string> the users forgotten */
	public array $forgotten = [];
	/** @var ?\Closure(CopyItem): void what happens right after an item is saved, as a runner dying */
	public ?\Closure $afterSave = null;

	#[\Override]
	public function create(CopyJob $job, array $items): int {
		$id = count($this->jobs) + 1;
		$this->jobs[$id] = new CopyJob($id, $job->userId, $job->target, $job->targetId, $job->mode, $job->conflict, $job->writeDecisions, $job->permanent, $job->state, $job->reason, $job->total, $job->createdAt, $job->updatedAt);
		foreach ($items as $item) {
			$itemId = count($this->items) + 1;
			$this->items[$itemId] = new CopyItem($itemId, $id, $item->position, $item->files, $item->xmp, $item->result, $item->outcomes, $item->created);
		}
		return $id;
	}

	#[\Override]
	public function job(int $id): ?CopyJob {
		return $this->jobs[$id] ?? null;
	}

	#[\Override]
	public function jobs(string $userId, int $limit): array {
		$jobs = array_values(array_filter($this->jobs, static fn (CopyJob $job): bool => $job->userId === $userId));
		usort($jobs, static fn (CopyJob $a, CopyJob $b): int => $b->id <=> $a->id);
		return array_slice($jobs, 0, $limit);
	}

	#[\Override]
	public function setState(int $id, CopyJobState $state, ?string $reason, int $now, array $from = []): bool {
		$job = $this->jobs[$id] ?? null;
		if ($job === null || ($from !== [] && !in_array($job->state, $from, true))) {
			return false;
		}
		$this->jobs[$id] = $this->withJob($job, $state, $reason, $now, $job->leaseUntil);
		return true;
	}

	#[\Override]
	public function takeLease(int $id, int $now, int $until): bool {
		$job = $this->jobs[$id] ?? null;
		if ($job === null || ($job->leaseUntil !== null && $job->leaseUntil > $now)) {
			return false;
		}
		$this->jobs[$id] = $this->withJob($job, $job->state, $job->reason, $job->updatedAt, $until);
		return true;
	}

	#[\Override]
	public function renewLease(int $id, int $until): void {
		$job = $this->jobs[$id];
		$this->jobs[$id] = $this->withJob($job, $job->state, $job->reason, $job->updatedAt, $until);
	}

	#[\Override]
	public function releaseLease(int $id): void {
		$job = $this->jobs[$id];
		$this->jobs[$id] = $this->withJob($job, $job->state, $job->reason, $job->updatedAt, null);
	}

	#[\Override]
	public function items(int $jobId, array $results = [], ?int $limit = null): array {
		$items = array_values(array_filter($this->items, static fn (CopyItem $item): bool => $item->jobId === $jobId && ($results === [] || in_array($item->result, $results, true))));
		usort($items, static fn (CopyItem $a, CopyItem $b): int => $a->position <=> $b->position);
		return $limit === null ? $items : array_slice($items, 0, $limit);
	}

	#[\Override]
	public function sourceIds(int $jobId): array {
		$ids = [];
		foreach ($this->items($jobId) as $item) {
			foreach ($item->files as $file) {
				$ids[] = $file->fileId;
			}
		}
		$ids = array_values(array_unique($ids));
		sort($ids);
		return $ids;
	}

	#[\Override]
	public function hasCreated(int $jobId, int $fileId): bool {
		return array_filter($this->items($jobId), static fn (CopyItem $item): bool => in_array($fileId, $item->created, true)) !== [];
	}

	#[\Override]
	public function saveItem(CopyItem $item): void {
		$this->items[$item->id] = $item;
		if ($this->afterSave !== null) {
			($this->afterSave)($item);
		}
	}

	#[\Override]
	public function counts(int $jobId): array {
		$counts = [];
		foreach ($this->items($jobId) as $item) {
			$counts[$item->result->value] = ($counts[$item->result->value] ?? 0) + 1;
		}
		return $counts;
	}

	#[\Override]
	public function forgetUser(string $userId): void {
		$this->forgotten[] = $userId;
	}

	private function withJob(CopyJob $job, CopyJobState $state, ?string $reason, int $now, ?int $leaseUntil): CopyJob {
		return new CopyJob($job->id, $job->userId, $job->target, $job->targetId, $job->mode, $job->conflict, $job->writeDecisions, $job->permanent, $state, $reason, $job->total, $job->createdAt, $now, $leaseUntil);
	}
}
