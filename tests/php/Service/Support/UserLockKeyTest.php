<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Support;

use OCA\Honeycomb\SelectionFolders\ScanRuns;
use OCA\Honeycomb\SelectionFolders\ServerRuns;
use OCA\Honeycomb\SelectionFolders\TagRuns;
use OCA\Honeycomb\Service\Hash\ServerHashRun;
use OCA\Honeycomb\Service\Trash\DuplicateTrash;
use OCA\Honeycomb\Service\Trash\OrphanedSidecarJob;
use OCA\Honeycomb\Service\Trash\RejectsTrashJob;
use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCA\Honeycomb\Tests\Service\FakeLockingProvider;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** The per-user locks fit core's `file_locks` for the longest user id Nextcloud allows. */
final class UserLockKeyTest extends TestCase {
	/** @return array<string, array{\Closure(string): string}> */
	public static function locks(): array {
		return [
			'hash run' => [ServerHashRun::lockKey(...)],
			'delete-rejected run' => [RejectsTrashJob::lockKey(...)],
			'orphaned-sidecar job' => [OrphanedSidecarJob::lockKey(...)],
			'selection-folder scan' => [static fn (string $userId): string => ServerRuns::lockKey($userId, ScanRuns::KIND)],
			'selection-folder tag run' => [static fn (string $userId): string => ServerRuns::lockKey($userId, TagRuns::KIND)],
			'duplicate cleanup' => [DuplicateTrash::lockKey(...)],
			'trash delete' => [TrashNameSpacing::lockKey(...)],
		];
	}

	/** @param \Closure(string): string $lockKey */
	#[DataProvider('locks')]
	public function testTheKeyFitsCoresLockTableForTheLongestUserIdAndDiffersPerUser(\Closure $lockKey): void {
		$keys = [$lockKey(str_repeat('a', 63) . '1'), $lockKey(str_repeat('a', 63) . '2')];

		$this->assertCount(2, array_unique($keys));
		$this->assertLessThanOrEqual(FakeLockingProvider::KEY_LENGTH, max(array_map(strlen(...), $keys)));
	}
}
