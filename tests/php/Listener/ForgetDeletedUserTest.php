<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Listener;

use OCA\Honeycomb\Domain\CleanupEntry;
use OCA\Honeycomb\Domain\CopyRecord;
use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\FolderDone;
use OCA\Honeycomb\Domain\FolderKind;
use OCA\Honeycomb\Domain\FolderSet;
use OCA\Honeycomb\Domain\PairRule;
use OCA\Honeycomb\Domain\QualityValue;
use OCA\Honeycomb\Domain\ResumePosition;
use OCA\Honeycomb\Domain\SeriesStatus;
use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\Domain\XmpCacheRow;
use OCA\Honeycomb\Immich\AssetDecision;
use OCA\Honeycomb\Immich\AssetKind;
use OCA\Honeycomb\Listener\ForgetDeletedUser;
use OCA\Honeycomb\Service\Lifecycle\UserRowStores;
use OCA\Honeycomb\Tests\Domain\XmpCacheRowTest;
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
use OCP\EventDispatcher\Event;
use OCP\IUser;
use OCP\User\Events\UserDeletedEvent;
use PHPUnit\Framework\TestCase;

final class ForgetDeletedUserTest extends TestCase {
	private FakeFlagStore $flags;
	private FakePositionStore $positions;
	private FakeTagStore $tags;
	private FakeVisualHashStore $hashes;
	private FakeQualityStore $quality;
	private FakeSeriesStore $series;
	private FakeXmpCacheStore $xmpCache;
	private FakeStatsStore $stats;
	private FakeImmichDecisionStore $immich;
	private FakeFolderDoneStore $done;
	private FakeImmichRetiredStore $retired;
	private FakeAlbumDoneStore $albumDone;
	private FakeDuplicateDismissalStore $dismissals;
	private FakeFolderKindStore $folderKinds;
	private FakePairRuleStore $pairRules;
	private FakeCleanupLogStore $cleanupLog;
	private FakeCopyRecordStore $copies;

	#[\Override]
	protected function setUp(): void {
		$this->flags = new FakeFlagStore();
		$this->flags->rows[7] = new FileFlag(7, Flag::Picked, false, 100, 'alice');
		$this->flags->rows[8] = new FileFlag(8, Flag::Picked, false, 100, 'bob');
		$this->positions = new FakePositionStore();
		$this->tags = new FakeTagStore();
		$this->hashes = new FakeVisualHashStore();
		$this->hashes->replace([new VisualHash(7, 'etag-7', 1, '0000000000000007', 'alice')]);
		$this->quality = new FakeQualityStore();
		$this->quality->replace([new QualityValue(7, 'etag-7', 1, 3.0, 0, 'alice')]);
		$this->series = new FakeSeriesStore();
		$this->xmpCache = new FakeXmpCacheStore();
		$this->stats = new FakeStatsStore();
		$this->immich = new FakeImmichDecisionStore();
		$this->done = new FakeFolderDoneStore();
		$this->retired = new FakeImmichRetiredStore();
		$this->albumDone = new FakeAlbumDoneStore();
		$this->dismissals = new FakeDuplicateDismissalStore();
		$this->folderKinds = new FakeFolderKindStore();
		$this->pairRules = new FakePairRuleStore();
		$this->cleanupLog = new FakeCleanupLogStore();
		$this->copies = new FakeCopyRecordStore();
		$this->copies->put('alice', 'alice-phone', [new CopyRecord('a1', 'a1', 1, 7, 3, 'c', 'e', false)], 100);
		$this->copies->put('bob', 'bob-camera', [new CopyRecord('b1', 'b1', 1, 8, 3, 'c', 'e', false)], 100);
		$this->done->put(new FolderDone(11, 'alice', 100, 5));
		$this->done->put(new FolderDone(12, 'bob', 100, 5));
		foreach (['alice', 'bob'] as $userId) {
			$this->tags->addToTagList($userId, ['Anna']);
			$this->series->add($userId, SeriesStatus::Open, 7, 8);
			$this->xmpCache->replace($userId, [XmpCacheRow::fromRequest(XmpCacheRowTest::item())]);
			$this->positions->save($userId, new ResumePosition(new FolderSet(['/Trip'], false), 7, 1, 2, 0));
			$this->stats->rows[$userId] = ['2026-11-19' => ['series_done' => 1]];
			$this->immich->decide($userId, "$userId-phone", new AssetDecision('0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', 3, null, Flag::Picked, false, 100, null, AssetKind::Photo, '2026-11-19T08:00:00.000Z'));
			$this->retired->retire($userId, "$userId-camera", 100);
			$this->folderKinds->set($userId, 11, FolderKind::Backup);
			$this->pairRules->set($userId, new PairRule(11, 12, 12, 0));
			$this->cleanupLog->record($userId, [new CleanupEntry('abcdefgh12345678', 7, 7, 11, 'Backup', 100, 100)]);
		}
	}

	private function registry(): UserRowStores {
		return new UserRowStores($this->series, $this->xmpCache, $this->tags, $this->positions, $this->stats, $this->immich, $this->done, $this->flags, $this->hashes, $this->quality, $this->retired, $this->albumDone, $this->dismissals, $this->copies, new FakeScanStore(), new FakeServerRunStore(), new FakeCopyJobStore(), $this->folderKinds, $this->pairRules, $this->cleanupLog, new FakeReadAheadStore(), new FakeTagQueue(), new FakeClassificationStore());
	}

	private function deleted(string $userId): UserDeletedEvent {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn($userId);
		return new UserDeletedEvent($user);
	}

	// spec: DECISIONS-001.33, DECISIONS-001.37, DECISIONS-002.13, TAGS-001.12, SERIES-003.29, SERIES-005.25, SERIES-006.14, XMP-006.8, STATS-001.28, IMMICH-003.9, IMMICH-003.32, FOLDERS-006.13, IMMICH-009.20, DUPLICATES-008.12, DUPLICATES-006.17
	public function testForgetsTheRowsOfTheDeletedUserOnlyAndLeavesTheFlags(): void {
		(new ForgetDeletedUser($this->registry()))->handle($this->deleted('alice'));

		$this->assertEquals([7 => new FileFlag(7, Flag::Picked, false, 100), 8 => new FileFlag(8, Flag::Picked, false, 100, 'bob')], $this->flags->find([7, 8]));
		$this->assertSame([], $this->positions->all('alice'));
		$this->assertCount(1, $this->positions->all('bob'));
		$this->assertSame([], $this->tags->tagList('alice'));
		$this->assertSame(['Anna'], $this->tags->tagList('bob'));
		$this->assertEquals([7 => new VisualHash(7, 'etag-7', 1, '0000000000000007')], $this->hashes->find([7]));
		$this->assertEquals([7 => new QualityValue(7, 'etag-7', 1, 3.0, 0)], $this->quality->find([7]));
		$this->assertArrayNotHasKey('alice', $this->series->rows);
		$this->assertSame([], $this->xmpCache->find('alice', [9]));
		$this->assertCount(1, $this->xmpCache->find('bob', [9]));
		$this->assertSame(['bob'], array_keys($this->stats->rows));
		$this->assertSame(['bob'], array_values(array_unique(array_column($this->series->series, 'userId'))));
		$this->assertSame(['bob'], array_column($this->immich->rows, 'user'));
		$this->assertSame(['bob' => ['bob-camera' => 100]], $this->retired->rows);
		$this->assertEquals([11 => new FolderDone(11, null, 100, 5), 12 => new FolderDone(12, 'bob', 100, 5)], $this->done->rows);
		$this->assertSame(['bob/bob-camera/b1'], array_keys($this->copies->rows));
		$this->assertSame([], $this->folderKinds->overrides('alice'));
		$this->assertSame([11 => FolderKind::Backup], $this->folderKinds->overrides('bob'));
		$this->assertSame([], $this->pairRules->rules('alice'));
		$this->assertCount(1, $this->pairRules->rules('bob'));
		$this->assertSame([], $this->cleanupLog->run('alice', 'abcdefgh12345678'));
		$this->assertCount(1, $this->cleanupLog->run('bob', 'abcdefgh12345678'));
	}

	public function testIgnoresAnotherEvent(): void {
		(new ForgetDeletedUser($this->registry()))->handle(new Event());

		$this->assertSame(['Anna'], $this->tags->tagList('alice'));
		$this->assertCount(1, $this->positions->all('alice'));
	}
}
