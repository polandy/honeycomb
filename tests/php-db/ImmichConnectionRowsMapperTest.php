<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Db\AlbumDoneMapper;
use OCA\Honeycomb\Db\ImmichConnectionRowsMapper;
use OCA\Honeycomb\Db\ImmichCopyMapper;
use OCA\Honeycomb\Db\ImmichDecisionMapper;
use OCA\Honeycomb\Db\ImmichPositionMapper;
use OCA\Honeycomb\Db\PositionMapper;
use OCA\Honeycomb\Domain\CopyRecord;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\FolderSet;
use OCA\Honeycomb\Domain\ResumePosition;
use OCA\Honeycomb\Immich\Adoption;
use OCA\Honeycomb\Immich\AlbumDone;
use OCA\Honeycomb\Immich\AssetDecision;
use OCA\Honeycomb\Immich\AssetKind;
use OCA\Honeycomb\Immich\ImmichPosition;
use OCA\Honeycomb\Immich\WrittenState;

/** The connections' rows across the decision, facet and position tables, and moving them, against a real database (ADR 0085). */
final class ImmichConnectionRowsMapperTest extends DbTestCase {
	/** More rows than one `IN` list takes. */
	private const int BEYOND_CHUNK = 2_500;

	private ImmichConnectionRowsMapper $rows;
	private ImmichDecisionMapper $decisions;
	private ImmichPositionMapper $positions;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->rows = new ImmichConnectionRowsMapper($this->db);
		$this->decisions = new ImmichDecisionMapper($this->db);
		$this->positions = new ImmichPositionMapper($this->db);
	}

	// spec: IMMICH-003.32
	public function testListsEachConnectionAndUserWithARowOrAPositionOnce(): void {
		$this->decisions->save('alice', 'alice-phone', [self::decision(1), self::decision(2)], 100);
		$this->decisions->save('bob', 'alice-phone', [self::decision(3)], 100);
		$this->positions->save('alice', self::position('alice-phone'));
		$this->positions->save('alice', self::position('alice-camera'));
		(new PositionMapper($this->db))->save('carol', new ResumePosition(new FolderSet(['/Trip'], false), 12, 3, 10, 30));

		$pairs = $this->rows->connections();

		$this->assertEqualsCanonicalizing([['alice-phone', 'alice'], ['alice-phone', 'bob'], ['alice-camera', 'alice']], $pairs);
	}

	// spec: IMMICH-003.32, IMMICH-005.45, IMMICH-009.20
	public function testListsAConnectionThatHasOnlyACopyRecordOrAnAlbumStatus(): void {
		(new ImmichCopyMapper($this->db))->put('alice', 'copies-only', [new CopyRecord(self::id(1), self::id(1), 1, 7, 3, 'checksum', 'etag', false)], 100);
		(new AlbumDoneMapper($this->db))->put('bob', 'albums-only', 'iceland', new AlbumDone(100, 2));

		$this->assertEqualsCanonicalizing([['copies-only', 'alice'], ['albums-only', 'bob']], $this->rows->connections());
	}

	// spec: IMMICH-003.33
	public function testCountsTheDecisionRowsOfOneUsersConnection(): void {
		$this->decisions->save('alice', 'alice-old', [self::decision(1), self::decision(2)], 100);
		$this->decisions->save('bob', 'alice-old', [self::decision(3)], 100);

		$this->assertSame(2, $this->rows->decisionCount('alice', 'alice-old'));
		$this->assertSame(0, $this->rows->decisionCount('alice', 'alice-new'));
	}

	// spec: IMMICH-003.33
	public function testAPlanCountsWhatWouldMoveAndChangesNothing(): void {
		$this->seed();

		$this->assertEquals(new Adoption(1, 1, 1), $this->rows->plan('alice', 'alice-old', 'alice-new'));

		$this->assertSame(2, $this->rows->decisionCount('alice', 'alice-old'));
		$this->assertSame(['alice-old'], array_map(static fn (ImmichPosition $position): string => $position->connectionId, $this->positions->all('alice')));
	}

	// spec: IMMICH-003.33
	public function testMovesTheUsersRowsFacetsAndPositionExceptTheAssetsTheNewConnectionHas(): void {
		$this->seed();

		$this->assertEquals(new Adoption(1, 1, 1), $this->rows->adopt('alice', 'alice-old', 'alice-new'));

		$this->assertEquals([self::id(1) => self::decision(1, 2, new WrittenState(Flag::Picked, 2, 2)), self::id(2) => self::decision(2, 5)], $this->decisions->find('alice', 'alice-new', [self::id(1), self::id(2)]));
		$this->assertSame([self::id(2)], array_keys($this->decisions->find('alice', 'alice-old', [self::id(1), self::id(2)])));
		$this->assertSame([self::id(3)], array_keys($this->decisions->find('bob', 'alice-old', [self::id(3)])));
		$this->assertSame(['alice-new'], array_map(static fn (ImmichPosition $position): string => $position->connectionId, $this->positions->all('alice')));
		$this->assertEquals(new Adoption(0, 1, 0), $this->rows->adopt('alice', 'alice-old', 'alice-new'));
	}

	// spec: IMMICH-003.33
	public function testThePositionStaysWhenTheNewConnectionHasOne(): void {
		$this->positions->save('alice', self::position('alice-old'));
		$this->positions->save('alice', self::position('alice-new'));

		$this->assertEquals(new Adoption(0, 0, 0), $this->rows->adopt('alice', 'alice-old', 'alice-new'));

		$this->assertCount(2, $this->positions->all('alice'));
	}

	// spec: IMMICH-003.33
	public function testMovesMoreRowsThanOneInListTakes(): void {
		$this->decisions->save('alice', 'alice-old', array_map(self::decision(...), range(1, self::BEYOND_CHUNK)), 100);
		$this->decisions->save('alice', 'alice-new', [self::decision(self::BEYOND_CHUNK)], 100);

		$this->assertEquals(new Adoption(self::BEYOND_CHUNK - 1, 1, 0), $this->rows->adopt('alice', 'alice-old', 'alice-new'));

		$this->assertSame(self::BEYOND_CHUNK, $this->rows->decisionCount('alice', 'alice-new'));
	}

	/** Alice's old connection with assets 1 and 2 and a position, her new one with asset 2, and Bob's asset 3 under the old id. */
	private function seed(): void {
		$this->decisions->save('alice', 'alice-old', [self::decision(1, 2), self::decision(2, 1)], 100);
		$this->decisions->markWritten('alice', 'alice-old', [self::id(1) => new WrittenState(Flag::Picked, 2, 2)]);
		$this->decisions->save('alice', 'alice-new', [self::decision(2, 5)], 100);
		$this->decisions->save('bob', 'alice-old', [self::decision(3)], 100);
		$this->positions->save('alice', self::position('alice-old'));
	}

	private static function id(int $n): string {
		return sprintf('00000000-0000-4000-8000-%012d', $n);
	}

	private static function decision(int $n, int $rating = 0, ?WrittenState $written = null): AssetDecision {
		return new AssetDecision(self::id($n), $rating, null, Flag::Picked, false, 1_000, 'Pixel 9 Pro', AssetKind::Photo, '2026-11-19T08:00:00.000Z', $written);
	}

	private static function position(string $connectionId): ImmichPosition {
		return new ImmichPosition($connectionId, self::id(1), 1_795_000_000, 1, 10, 100);
	}
}
