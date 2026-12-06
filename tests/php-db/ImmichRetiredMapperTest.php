<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Db\ImmichRetiredMapper;
use OCA\Honeycomb\Immich\RetiredConnection;

/** When the sweep first found each Immich connection gone, against a real database (ADR 0085). */
final class ImmichRetiredMapperTest extends DbTestCase {
	private ImmichRetiredMapper $retired;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->retired = new ImmichRetiredMapper($this->db);
	}

	// spec: IMMICH-003.32
	public function testRecordsTheFirstTimeAConnectionWasFoundGoneAndKeepsIt(): void {
		$this->retired->retire('alice', 'alice-old', 100);
		$this->retired->retire('alice', 'alice-old', 200);
		$this->retired->retire('bob', 'alice-old', 300);

		$this->assertEquals([new RetiredConnection('alice-old', 'alice', 100), new RetiredConnection('alice-old', 'bob', 300)], $this->retired->all());
	}

	// spec: IMMICH-003.32
	public function testRemovesTheRecordOfOneConnectionOfOneUser(): void {
		$this->retired->retire('alice', 'alice-old', 100);
		$this->retired->retire('alice', 'alice-camera', 100);
		$this->retired->retire('bob', 'alice-old', 100);

		$this->retired->remove('alice', 'alice-old');

		$this->assertEquals([new RetiredConnection('alice-camera', 'alice', 100), new RetiredConnection('alice-old', 'bob', 100)], $this->retired->all());
	}

	// spec: IMMICH-003.32
	public function testDeletingTheUserRemovesTheirRecords(): void {
		$this->retired->retire('alice', 'alice-old', 100);
		$this->retired->retire('bob', 'bob-old', 100);

		$this->retired->forgetUser('alice');

		$this->assertEquals([new RetiredConnection('bob-old', 'bob', 100)], $this->retired->all());
	}
}
