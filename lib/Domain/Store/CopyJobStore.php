<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

use OCA\Honeycomb\Domain\Copy\CopyItem;
use OCA\Honeycomb\Domain\Copy\CopyJob;
use OCA\Honeycomb\Domain\Copy\CopyJobState;
use OCA\Honeycomb\Domain\Copy\CopyPhotoResult;

/** Where copy jobs and their photos are kept (ADR 0112). */
interface CopyJobStore extends UserRowStore {
	/**
	 * Stores the job and its photos in one transaction and returns the job's id.
	 * @param list<CopyItem> $items
	 * @throws \OCP\DB\Exception
	 */
	public function create(CopyJob $job, array $items): int;

	/**
	 * The job with this id, of any user, or null.
	 * @throws \OCP\DB\Exception
	 */
	public function job(int $id): ?CopyJob;

	/**
	 * The user's newest jobs, newest first.
	 * @return list<CopyJob>
	 * @throws \OCP\DB\Exception
	 */
	public function jobs(string $userId, int $limit): array;

	/**
	 * Sets the job's state when it is one of `$from` (any when empty); whether it was set.
	 * @param list<CopyJobState> $from
	 * @throws \OCP\DB\Exception
	 */
	public function setState(int $id, CopyJobState $state, ?string $reason, int $now, array $from = []): bool;

	/**
	 * Takes the job's lease until `$until` when no one holds it at `$now`; whether it was taken.
	 * @throws \OCP\DB\Exception
	 */
	public function takeLease(int $id, int $now, int $until): bool;

	/**
	 * Moves the lease the caller holds on to `$until`.
	 * @throws \OCP\DB\Exception
	 */
	public function renewLease(int $id, int $until): void;

	/**
	 * Lets the job's lease go.
	 * @throws \OCP\DB\Exception
	 */
	public function releaseLease(int $id): void;

	/**
	 * The job's photos with one of these results, in the order sent, at most `$limit`; every photo with no results given.
	 * @param list<CopyPhotoResult> $results
	 * @return list<CopyItem>
	 * @throws \OCP\DB\Exception
	 */
	public function items(int $jobId, array $results = [], ?int $limit = null): array;

	/**
	 * The file ids of every file of the job's photos, ascending.
	 * @return list<int>
	 * @throws \OCP\DB\Exception
	 */
	public function sourceIds(int $jobId): array;

	/**
	 * Whether the job created the file and keeps it.
	 * @throws \OCP\DB\Exception
	 */
	public function hasCreated(int $jobId, int $fileId): bool;

	/**
	 * Saves the photo's result, outcomes and created files.
	 * @throws \OCP\DB\Exception
	 */
	public function saveItem(CopyItem $item): void;

	/**
	 * How many of the job's photos have each result.
	 * @return array<string, int> by result
	 * @throws \OCP\DB\Exception
	 */
	public function counts(int $jobId): array;
}
