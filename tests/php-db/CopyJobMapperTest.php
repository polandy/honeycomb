<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Db\CopyJobMapper;
use OCA\Honeycomb\Domain\Copy\CopyConflict;
use OCA\Honeycomb\Domain\Copy\CopyFileKind;
use OCA\Honeycomb\Domain\Copy\CopyFileOutcome;
use OCA\Honeycomb\Domain\Copy\CopyFileReason;
use OCA\Honeycomb\Domain\Copy\CopyItem;
use OCA\Honeycomb\Domain\Copy\CopyJob;
use OCA\Honeycomb\Domain\Copy\CopyJobState;
use OCA\Honeycomb\Domain\Copy\CopyMode;
use OCA\Honeycomb\Domain\Copy\CopyPhotoResult;
use OCA\Honeycomb\Domain\Copy\CopySource;

/** Copy jobs and their photos against a real database: the conditional state, the lease and resuming from the rows (MOVE-006, ADR 0112). */
final class CopyJobMapperTest extends DbTestCase {
	private CopyJobMapper $mapper;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->mapper = new CopyJobMapper($this->db);
	}

	private static function job(string $userId = 'alice'): CopyJob {
		return new CopyJob(0, $userId, '/Sorted/2026', 77, CopyMode::Raw, CopyConflict::Replace, true, false, CopyJobState::Running, null, 2, 100, 100);
	}

	/** @return list<CopyItem> */
	private static function items(): array {
		return [
			new CopyItem(0, 0, 0, [new CopySource(1, 'e1', CopyFileKind::Raw), new CopySource(3, 'e3', CopyFileKind::Sidecar)], '<x:xmpmeta/>'),
			new CopyItem(0, 0, 1, [new CopySource(4, 'e4', CopyFileKind::Rendered)], null),
		];
	}

	// spec: MOVE-006.5, MOVE-006.20
	public function testAJobAndItsPhotosAreStoredAndReadBack(): void {
		$id = $this->mapper->create(self::job(), self::items());
		$this->mapper->create(self::job('bob'), []);

		$job = $this->mapper->job($id);
		$items = $this->mapper->items($id);

		$this->assertEquals(new CopyJob($id, 'alice', '/Sorted/2026', 77, CopyMode::Raw, CopyConflict::Replace, true, false, CopyJobState::Running, null, 2, 100, 100), $job);
		$this->assertSame([0, 1], array_map(static fn (CopyItem $item): int => $item->position, $items));
		$this->assertEquals(self::items()[0]->files, $items[0]->files);
		$this->assertSame('<x:xmpmeta/>', $items[0]->xmp);
		$this->assertNull($items[1]->xmp);
		$this->assertSame([$id], array_map(static fn (CopyJob $each): int => $each->id, $this->mapper->jobs('alice', 20)));
		$this->assertSame(['pending' => 2], $this->mapper->counts($id));
	}

	// spec: MOVE-006.24
	public function testTheSourceIdsAreEveryFileOfTheJobsPhotosAndNoOtherJobs(): void {
		$id = $this->mapper->create(self::job(), self::items());
		$this->mapper->create(self::job(), [new CopyItem(0, 0, 0, [new CopySource(9, 'e9', CopyFileKind::Raw)], null)]);
		$empty = $this->mapper->create(self::job('bob'), []);

		$this->assertSame([1, 3, 4], $this->mapper->sourceIds($id));
		$this->assertSame([], $this->mapper->sourceIds($empty));
	}

	// spec: MOVE-006.38
	public function testAFileIsCreatedByTheJobThatSavedItsWholeIdOnly(): void {
		$id = $this->mapper->create(self::job(), self::items());
		$other = $this->mapper->create(self::job(), self::items());
		$this->assertFalse($this->mapper->hasCreated($id, 501), 'nothing copied yet');
		$this->mapper->saveItem($this->mapper->items($id)[1]->with(CopyPhotoResult::Copied, [], [7, 1501]));
		$this->mapper->saveItem($this->mapper->items($id)[0]->with(CopyPhotoResult::Copied, [], [9]));

		$this->assertTrue($this->mapper->hasCreated($id, 1501));
		$this->assertTrue($this->mapper->hasCreated($id, 9));
		$this->assertFalse($this->mapper->hasCreated($id, 501), 'a part of another id is no match');
		$this->assertFalse($this->mapper->hasCreated($other, 1501));
	}

	// spec: MOVE-006.18
	public function testAPhotoSavedFileByFileReadsBackWithItsCopiesAndOutcomes(): void {
		$id = $this->mapper->create(self::job(), self::items());
		$first = $this->mapper->items($id)[0];

		$this->mapper->saveItem($first->with(CopyPhotoResult::Copying, [], [501]));
		$copying = $this->mapper->items($id, [CopyPhotoResult::Copying, CopyPhotoResult::Pending], 1)[0];
		$outcome = CopyFileOutcome::copied(1, 'A.RAF', 501, '/Sorted/2026/A.RAF', 'etag-501', true);
		$this->mapper->saveItem($copying->with(CopyPhotoResult::Failed, [$outcome, CopyFileOutcome::notCopied(3, 'A.RAF.xmp', CopyFileOutcome::FAILED, CopyFileReason::Quota)], []));

		$this->assertSame([501], $copying->created);
		$this->assertSame(CopyPhotoResult::Copying, $copying->result);
		$failed = $this->mapper->items($id, [CopyPhotoResult::Failed]);
		$this->assertCount(1, $failed);
		$this->assertEquals([$outcome, CopyFileOutcome::notCopied(3, 'A.RAF.xmp', CopyFileOutcome::FAILED, CopyFileReason::Quota)], $failed[0]->outcomes);
		$this->assertEquals(['failed' => 1, 'pending' => 1], $this->mapper->counts($id));
	}

	// spec: MOVE-006.16, MOVE-006.19
	public function testTheStateChangesOnlyFromTheGivenStatesAndOneWorkerHoldsTheLease(): void {
		$id = $this->mapper->create(self::job(), []);

		$this->assertFalse($this->mapper->setState($id, CopyJobState::Stopped, null, 110, [CopyJobState::Stopping]));
		$this->assertTrue($this->mapper->setState($id, CopyJobState::Stopping, null, 120, [CopyJobState::Running]));
		$this->assertTrue($this->mapper->takeLease($id, 130, 430));
		$this->assertFalse($this->mapper->takeLease($id, 200, 500));
		$this->mapper->renewLease($id, 600);
		$this->assertFalse($this->mapper->takeLease($id, 599, 900));
		$this->assertTrue($this->mapper->takeLease($id, 600, 900));
		$this->mapper->releaseLease($id);

		$job = $this->mapper->job($id);
		$this->assertSame([CopyJobState::Stopping, 120, null], [$job?->state, $job?->updatedAt, $job?->leaseUntil]);
	}

	// spec: MOVE-006.20
	public function testTheJobsGoWithTheUser(): void {
		$alice = $this->mapper->create(self::job(), self::items());
		$bob = $this->mapper->create(self::job('bob'), self::items());

		$this->mapper->forgetUser('alice');

		$this->assertNull($this->mapper->job($alice));
		$this->assertSame([], $this->mapper->items($alice));
		$this->assertCount(2, $this->mapper->items($bob));
	}
}
