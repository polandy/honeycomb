<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Immich\AssetChange;
use OCA\Honeycomb\Immich\WrittenState;
use OCP\AppFramework\Utility\ITimeFactory;
use PHPUnit\Framework\TestCase;

final class ImmichWriteStatsTest extends TestCase {
	use WritesToImmich;

	private const string REJECT = '00000000-0000-4000-8000-000000000001';
	private const string FAILED = '00000000-0000-4000-8000-000000000002';
	private const string RATED = '00000000-0000-4000-8000-000000000003';
	private const string PICK = '00000000-0000-4000-8000-000000000004';

	#[\Override]
	protected function setUp(): void {
		$this->decisions = new FakeImmichDecisionStore();
		$this->decide(self::REJECT, Flag::Rejected, 0);
		$this->decide(self::FAILED, Flag::Picked, 3);
		$this->decide(self::RATED, Flag::Rejected, 4);
		$this->decide(self::PICK, Flag::Picked, 5);
		$this->immichAnswers('DELETE /assets', 204);
		$this->immichAnswers('POST /trash/restore/assets', 200, ['count' => 1]);
		$this->immichAnswers('PUT /assets/' . self::FAILED, 400, ['message' => 'Not found or no asset.update access']);
		foreach ([self::REJECT, self::RATED, self::PICK] as $id) {
			$this->immichAnswers('PUT /assets/' . $id, 200, ['id' => $id]);
		}
	}

	// spec: STATS-001.89
	// spec: IMMICH-004.14
	public function testAWriteCountsEachWrittenAssetAndNotTheFailedOne(): void {
		$write = $this->write();

		$write->write($this->connection(), [
			['assetId' => self::REJECT, 'trash' => true, 'immichRating' => null],
			['assetId' => self::FAILED, 'favorite' => true, 'rating' => 3, 'immichRating' => 3],
			['assetId' => self::RATED, 'archived' => true, 'rating' => 4, 'immichRating' => 4],
			['assetId' => self::PICK, 'favorite' => true, 'rating' => 5, 'immichRating' => 5],
		]);

		$this->assertSame([
			'pictures_decided' => 3, 'pictures_picked' => 1, 'pictures_rejected' => 2, 'ratings_set' => 2,
			'trash_files' => 1, 'trash_pictures' => 1,
		], $this->counted(self::NOW));
	}

	// spec: STATS-001.89
	public function testAWriteOfWhatWasWrittenAlreadyCountsNothing(): void {
		$write = $this->write();
		$changes = [['assetId' => self::PICK, 'favorite' => true, 'rating' => 5, 'immichRating' => 5]];
		$write->write($this->connection(), $changes);
		$this->stats->rows = [];

		$write->write($this->connection(), $changes);

		$this->assertSame([], $this->counted(self::NOW));
	}

	// spec: STATS-001.89
	public function testARestoreOfAWrittenRejectTakesItsFlagCountsBackAndKeepsTheTrash(): void {
		$write = $this->write();
		$write->write($this->connection(), [['assetId' => self::REJECT, 'trash' => true, 'immichRating' => null]]);

		$write->write($this->connection(), [['assetId' => self::REJECT, 'restore' => true, 'unflag' => true, 'archived' => false, 'immichRating' => null]]);

		$this->assertSame(['pictures_decided' => 0, 'pictures_rejected' => 0, 'trash_files' => 1, 'trash_pictures' => 1], $this->counted(self::NOW));
	}

	// spec: STATS-001.89
	public function testAWriteWhereEveryAssetFailedCountsNothing(): void {
		$this->write()->write($this->connection(), [['assetId' => self::FAILED, 'favorite' => true, 'rating' => 3, 'immichRating' => 3]]);

		$this->assertSame([], $this->counted(self::NOW));
	}

	// spec: STATS-001.89
	public function testAWriteOfAUserWhoIsGoneCountsNothing(): void {
		$change = AssetChange::fromRequest(['assetId' => self::PICK, 'favorite' => true, 'rating' => 5, 'immichRating' => 5]);

		$this->writeStats($this->createStub(ITimeFactory::class), self::NOW)->count('bob', [['change' => $change, 'before' => null, 'after' => new WrittenState(Flag::Picked, 5, 5)]]);

		$this->assertSame([], $this->counted(self::NOW));
	}

	// spec: STATS-001.89
	public function testARestoreOfAnAssetThatWasNotARejectTakesNothingBack(): void {
		$change = AssetChange::fromRequest(['assetId' => self::PICK, 'restore' => true, 'immichRating' => 5]);

		$this->writeStats($this->createStub(ITimeFactory::class), self::NOW)->count('alice', [['change' => $change, 'before' => new WrittenState(Flag::Picked, 5, 5), 'after' => new WrittenState(Flag::Picked, 5, 5)]]);

		$this->assertSame([], $this->counted(self::NOW));
	}

	// spec: STATS-001.89
	public function testARatingKeptFromImmichCountsNothing(): void {
		$this->write()->write($this->connection(), [['assetId' => self::PICK, 'immichRating' => 2, 'keptUpdatedAt' => '2026-11-22T10:00:00.000Z']]);

		$this->assertArrayNotHasKey('ratings_set', $this->counted(self::NOW));
	}

	// spec: STATS-001.89
	public function testARestoreOfAnArchivedRejectTakesNoTrashCountBack(): void {
		$write = $this->write();
		$write->write($this->connection(), [['assetId' => self::RATED, 'archived' => true, 'rating' => 4, 'immichRating' => 4]]);

		$this->stats->rows = ['alice' => [gmdate('Y-m-d', self::NOW) => ['trash_pictures' => 3]]];

		$write->write($this->connection(), [['assetId' => self::RATED, 'restore' => true, 'unflag' => true, 'archived' => false, 'rating' => 4, 'immichRating' => 4]]);

		$this->assertSame(3, $this->counted(self::NOW)['trash_pictures']);
	}

	// spec: STATS-001.89
	public function testAPickChangedToARejectAfterItsWriteCountsNet(): void {
		$write = $this->write();
		$write->write($this->connection(), [['assetId' => self::PICK, 'favorite' => true, 'rating' => 5, 'immichRating' => 5]]);
		$this->stats->rows = ['alice' => [gmdate('Y-m-d', self::NOW) => ['pictures_decided' => 1, 'pictures_picked' => 1]]];
		$this->decide(self::PICK, Flag::Rejected, 5);

		$write->write($this->connection(), [['assetId' => self::PICK, 'trash' => true, 'immichRating' => 5]]);

		$this->assertSame(['pictures_decided' => 1, 'pictures_picked' => 0, 'pictures_rejected' => 1, 'trash_files' => 1, 'trash_pictures' => 1], $this->counted(self::NOW));
	}

	// spec: STATS-001.89
	public function testARatingClearedAfterItsWriteCountsOneChange(): void {
		$write = $this->write();
		$write->write($this->connection(), [['assetId' => self::PICK, 'favorite' => true, 'rating' => 5, 'immichRating' => 5]]);
		$this->stats->rows = [];
		$this->decide(self::PICK, Flag::Picked, 0);

		$write->write($this->connection(), [['assetId' => self::PICK, 'favorite' => true, 'rating' => null, 'immichRating' => null]]);

		$this->assertSame(['ratings_set' => 1], $this->counted(self::NOW));
	}
}
