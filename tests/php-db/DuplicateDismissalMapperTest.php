<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Db\DuplicateDismissalMapper;

/** The dismissed duplicate groups against a real database (DUPLICATES-005.7). */
final class DuplicateDismissalMapperTest extends DbTestCase {
	private const string A = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
	private const string B = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

	private DuplicateDismissalMapper $mapper;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->mapper = new DuplicateDismissalMapper($this->db);
	}

	// spec: DUPLICATES-005.7
	public function testADismissalBelongsToOneUser(): void {
		$this->mapper->dismiss('alice', self::A, 100);
		$this->mapper->dismiss('alice', self::B, 101);

		$this->assertEqualsCanonicalizing([self::A, self::B], $this->mapper->fingerprints('alice'));
		$this->assertSame([], $this->mapper->fingerprints('bob'));
	}

	// spec: DUPLICATES-005.7
	public function testDismissingTwiceKeepsOneRow(): void {
		$this->mapper->dismiss('alice', self::A, 100);
		$this->mapper->dismiss('alice', self::A, 200);

		$this->assertSame([self::A], $this->mapper->fingerprints('alice'));
	}

	public function testForgetUserRemovesOnlyThatUsersRows(): void {
		$this->mapper->dismiss('alice', self::A, 100);
		$this->mapper->dismiss('bob', self::A, 100);

		$this->mapper->forgetUser('alice');

		$this->assertSame([], $this->mapper->fingerprints('alice'));
		$this->assertSame([self::A], $this->mapper->fingerprints('bob'));
	}
}
