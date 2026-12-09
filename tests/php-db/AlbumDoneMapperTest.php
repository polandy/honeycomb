<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Db\AlbumDoneMapper;
use OCA\Honeycomb\Immich\AlbumDone;

/** The per-user album done statuses against a real database (IMMICH-005.12 to .16, .45). */
final class AlbumDoneMapperTest extends DbTestCase {
	private AlbumDoneMapper $mapper;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->mapper = new AlbumDoneMapper($this->db);
	}

	// spec: IMMICH-005.13
	public function testPutReplacesTheStatusOfTheSameAlbum(): void {
		$this->mapper->put('alice', 'phone', 'iceland', new AlbumDone(100, 40));
		$this->mapper->put('alice', 'phone', 'iceland', new AlbumDone(200, 43));

		$this->assertEquals(['iceland' => new AlbumDone(200, 43)], $this->mapper->find('alice', 'phone', ['iceland', 'kids']));
	}

	// spec: IMMICH-005.16
	public function testAStatusBelongsToOneUserAndOneConnection(): void {
		$this->mapper->put('alice', 'phone', 'iceland', new AlbumDone(100, 40));

		$this->assertSame([], $this->mapper->find('bob', 'phone', ['iceland']));
		$this->assertSame([], $this->mapper->find('alice', 'ipad', ['iceland']));
	}

	// spec: IMMICH-005.14
	public function testRemoveDropsOnlyThatStatusAndNeverFailsForNone(): void {
		$this->mapper->put('alice', 'phone', 'iceland', new AlbumDone(100, 40));
		$this->mapper->put('alice', 'phone', 'kids', new AlbumDone(100, 9));

		$this->mapper->remove('alice', 'phone', 'iceland');
		$this->mapper->remove('alice', 'phone', 'never');

		$this->assertSame(['kids'], $this->mapper->doneAlbumIds('alice', 'phone'));
	}

	// spec: IMMICH-005.16
	public function testDeletingTheUserRemovesTheirStatusesOnly(): void {
		$this->mapper->put('alice', 'phone', 'iceland', new AlbumDone(100, 40));
		$this->mapper->put('bob', 'phone', 'iceland', new AlbumDone(100, 40));

		$this->mapper->forgetUser('alice');

		$this->assertSame([], $this->mapper->doneAlbumIds('alice', 'phone'));
		$this->assertSame(['iceland'], $this->mapper->doneAlbumIds('bob', 'phone'));
	}

	// spec: IMMICH-005.45
	public function testKeepOnlyDropsTheStatusesOfConnectionsNotKept(): void {
		$this->mapper->put('alice', 'phone', 'iceland', new AlbumDone(100, 40));
		$this->mapper->put('alice', 'old', 'iceland', new AlbumDone(100, 40));
		$this->mapper->put('bob', 'phone', 'iceland', new AlbumDone(100, 40));

		$removed = $this->mapper->keepOnly([['phone', 'alice']]);

		$this->assertSame(2, $removed);
		$this->assertSame(['iceland'], $this->mapper->doneAlbumIds('alice', 'phone'));
		$this->assertSame([], $this->mapper->doneAlbumIds('alice', 'old'));
		$this->assertSame([], $this->mapper->doneAlbumIds('bob', 'phone'));
	}

	public function testALongAlbumIdFits(): void {
		$id = str_repeat('a', 64);
		$this->mapper->put('alice', 'phone', $id, new AlbumDone(1, 0));

		$this->assertEquals([$id => new AlbumDone(1, 0)], $this->mapper->find('alice', 'phone', [$id]));
	}
}
