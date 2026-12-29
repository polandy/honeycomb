<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Lifecycle;

use OCA\Honeycomb\Service\Lifecycle\UserRowStores;
use OCA\Honeycomb\Tests\Immich\FakeAlbumDoneStore;
use OCA\Honeycomb\Tests\Immich\FakeClassificationStore;
use OCA\Honeycomb\Tests\Immich\FakeImmichDecisionStore;
use OCA\Honeycomb\Tests\Immich\FakeImmichRetiredStore;
use OCA\Honeycomb\Tests\SelectionFolders\FakeReadAheadStore;
use OCA\Honeycomb\Tests\SelectionFolders\FakeScanStore;
use OCA\Honeycomb\Tests\SelectionFolders\FakeServerRunStore;
use OCA\Honeycomb\Tests\SelectionFolders\FakeTagQueue;
use OCA\Honeycomb\Tests\Service\FakeCleanupLogStore;
use OCA\Honeycomb\Tests\Service\FakeCopyJobStore;
use OCA\Honeycomb\Tests\Service\FakeCopyRecordStore;
use OCA\Honeycomb\Tests\Service\FakeDuplicateDismissalStore;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeFolderDoneStore;
use OCA\Honeycomb\Tests\Service\FakeFolderKindStore;
use OCA\Honeycomb\Tests\Service\FakePairRuleStore;
use OCA\Honeycomb\Tests\Service\FakePositionStore;
use OCA\Honeycomb\Tests\Service\FakeQualityStore;
use OCA\Honeycomb\Tests\Service\FakeSeriesStore;
use OCA\Honeycomb\Tests\Service\FakeStatsStore;
use OCA\Honeycomb\Tests\Service\FakeTagStore;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCA\Honeycomb\Tests\Service\FakeXmpCacheStore;
use PHPUnit\Framework\TestCase;

final class UserRowStoresTest extends TestCase {
	public function testListsEveryStoreThatKeepsRowsPerUser(): void {
		$tags = new FakeTagStore();
		$series = new FakeSeriesStore();
		$xmpCache = new FakeXmpCacheStore();
		$positions = new FakePositionStore();
		$stats = new FakeStatsStore();
		$immich = new FakeImmichDecisionStore();
		$done = new FakeFolderDoneStore();
		$flags = new FakeFlagStore();
		$hashes = new FakeVisualHashStore();
		$quality = new FakeQualityStore();
		$retired = new FakeImmichRetiredStore();
		$albumDone = new FakeAlbumDoneStore();
		$dismissals = new FakeDuplicateDismissalStore();
		$folderKinds = new FakeFolderKindStore();
		$pairRules = new FakePairRuleStore();
		$cleanupLog = new FakeCleanupLogStore();
		$copies = new FakeCopyRecordStore();
		$selectionFolders = new FakeScanStore();
		$selectionFolderRuns = new FakeServerRunStore();
		$copyJobs = new FakeCopyJobStore();
		$readAhead = new FakeReadAheadStore();
		$tagQueue = new FakeTagQueue();
		$immichKinds = new FakeClassificationStore();

		$all = (new UserRowStores($series, $xmpCache, $tags, $positions, $stats, $immich, $done, $flags, $hashes, $quality, $retired, $albumDone, $dismissals, $copies, $selectionFolders, $selectionFolderRuns, $copyJobs, $folderKinds, $pairRules, $cleanupLog, $readAhead, $tagQueue, $immichKinds))->all();

		$this->assertSame([$series, $xmpCache, $tags, $positions, $stats, $immich, $done, $flags, $hashes, $quality, $retired, $albumDone, $dismissals, $copies, $selectionFolders, $selectionFolderRuns, $copyJobs, $folderKinds, $pairRules, $cleanupLog, $readAhead, $tagQueue, $immichKinds], $all);
	}
}
