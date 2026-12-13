<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Duplicates;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Duplicates\DuplicateDismissals;
use OCA\Honeycomb\Tests\Service\FakeDuplicateDismissalStore;
use OCP\AppFramework\Utility\ITimeFactory;
use PHPUnit\Framework\TestCase;

final class DuplicateDismissalsTest extends TestCase {
	private const string ID = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';

	private FakeDuplicateDismissalStore $store;
	private DuplicateDismissals $dismissals;

	#[\Override]
	protected function setUp(): void {
		$this->store = new FakeDuplicateDismissalStore();
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(1234);
		$this->dismissals = new DuplicateDismissals($this->store, $time);
	}

	// spec: DUPLICATES-005.7
	public function testStoresTheFingerprintOfTheGroupForTheUser(): void {
		$this->dismissals->dismiss('alice', self::ID);

		$this->assertSame(['alice/' . self::ID => 1234], $this->store->rows);
	}

	// spec: DUPLICATES-005.7
	public function testRefusesAnIdThatIsNoFingerprintAndStoresNothing(): void {
		foreach (['', 'abc', strtoupper(self::ID), self::ID . '0', '../' . substr(self::ID, 3)] as $id) {
			try {
				$this->dismissals->dismiss('alice', $id);
				$this->fail("accepted '$id'");
			} catch (InvalidRequestException $exception) {
				$this->assertSame(Reason::BadValue, $exception->reason);
			}
		}
		$this->assertSame([], $this->store->rows);
	}
}
