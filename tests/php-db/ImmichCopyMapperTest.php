<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Db\ImmichCopyMapper;
use OCA\Honeycomb\Domain\CopyRecord;

/** The copy records of the move to Nextcloud against a real database (IMMICH-009.1, ADR 0103). */
final class ImmichCopyMapperTest extends DbTestCase {
	private const string RAW = '00000000-0000-4000-8000-000000000001';
	private const string JPEG = '00000000-0000-4000-8000-000000000002';
	private const string SINGLE = '00000000-0000-4000-8000-000000000003';
	private const string CHECKSUM = 'q83vEjRWeJq83vEjRWeJq83vEjQ=';

	private ImmichCopyMapper $mapper;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->mapper = new ImmichCopyMapper($this->db);
	}

	// spec: IMMICH-009.1
	public function testAPairIsFoundByAssetAndByPicture(): void {
		$this->mapper->put('alice', 'phone', [$this->record(self::RAW, 11), $this->record(self::JPEG, 12, motion: true)], 100);
		$this->mapper->put('alice', 'phone', [new CopyRecord(self::SINGLE, self::SINGLE, 1, 13, 5, self::CHECKSUM, 'e', false)], 100);

		$this->assertEquals([self::JPEG => $this->record(self::JPEG, 12, motion: true)], $this->mapper->find('alice', 'phone', [self::JPEG, 'unknown']));
		$this->assertEquals([$this->record(self::RAW, 11), $this->record(self::JPEG, 12, motion: true)], $this->mapper->ofPictures('alice', 'phone', [self::RAW]));
		$this->assertSame([], $this->mapper->find('alice', 'camera', [self::JPEG]));
		$this->assertSame([], $this->mapper->find('bob', 'phone', [self::JPEG]));
	}

	// spec: IMMICH-009.1, IMMICH-009.13
	public function testARemovedRecordIsMarkedAndANewCopyReplacesIt(): void {
		$this->mapper->put('alice', 'phone', [$this->record(self::RAW, 11), $this->record(self::JPEG, 12)], 100);

		$this->mapper->markRemoved('alice', 'phone', [self::RAW, self::JPEG], 200);
		$removed = $this->mapper->find('alice', 'phone', [self::RAW]);
		$this->mapper->put('alice', 'phone', [$this->record(self::RAW, 21)], 300);

		$this->assertSame(200, $removed[self::RAW]->removedAt);
		$this->assertEquals($this->record(self::RAW, 21), $this->mapper->find('alice', 'phone', [self::RAW])[self::RAW]);
		$this->assertSame(200, $this->mapper->find('alice', 'phone', [self::JPEG])[self::JPEG]->removedAt);
	}

	// spec: IMMICH-009.22
	public function testARestoredRecordCountsAsInImmichAgainForItsUserAndConnectionOnly(): void {
		foreach ([['alice', 'phone'], ['alice', 'camera'], ['bob', 'phone']] as [$user, $connection]) {
			$this->mapper->put($user, $connection, [$this->record(self::RAW, 11)], 100);
			$this->mapper->markRemoved($user, $connection, [self::RAW], 200);
		}

		$this->mapper->markRestored('alice', 'phone', [self::RAW]);

		$this->assertEquals($this->record(self::RAW, 11), $this->mapper->find('alice', 'phone', [self::RAW])[self::RAW]);
		$this->assertSame(200, $this->mapper->find('alice', 'camera', [self::RAW])[self::RAW]->removedAt);
		$this->assertSame(200, $this->mapper->find('bob', 'phone', [self::RAW])[self::RAW]->removedAt);
	}

	// spec: IMMICH-008.29
	public function testAForgottenRecordGoesAloneForItsUserAndConnection(): void {
		$this->mapper->put('alice', 'phone', [$this->record(self::RAW, 11), $this->record(self::JPEG, 12)], 100);
		$this->mapper->put('alice', 'camera', [$this->record(self::RAW, 13)], 100);
		$this->mapper->put('bob', 'phone', [$this->record(self::RAW, 14)], 100);

		$this->mapper->forget('alice', 'phone', [self::RAW]);

		$this->assertSame([self::JPEG], array_keys($this->mapper->find('alice', 'phone', [self::RAW, self::JPEG])));
		$this->assertCount(1, $this->mapper->find('alice', 'camera', [self::RAW]));
		$this->assertCount(1, $this->mapper->find('bob', 'phone', [self::RAW]));
	}

	// spec: IMMICH-009.20
	public function testTheRecordsGoWithTheUserAndWithAConnectionNotKept(): void {
		$this->mapper->put('alice', 'phone', [$this->record(self::RAW, 11)], 100);
		$this->mapper->put('alice', 'camera', [$this->record(self::RAW, 12)], 100);
		$this->mapper->put('bob', 'phone', [$this->record(self::RAW, 13)], 100);

		$removed = $this->mapper->keepOnly([['phone', 'alice'], ['phone', 'bob']]);
		$this->mapper->forgetUser('bob');

		$this->assertSame(1, $removed);
		$this->assertCount(1, $this->mapper->find('alice', 'phone', [self::RAW]));
		$this->assertSame([], $this->mapper->find('alice', 'camera', [self::RAW]));
		$this->assertSame([], $this->mapper->find('bob', 'phone', [self::RAW]));
	}

	private function record(string $assetId, int $fileId, bool $motion = false): CopyRecord {
		return new CopyRecord($assetId, self::RAW, 2, $fileId, 4_000_000_000, self::CHECKSUM, 'etag-' . $fileId, $motion);
	}
}
