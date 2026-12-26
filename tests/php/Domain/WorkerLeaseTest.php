<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\WorkerLease;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class WorkerLeaseTest extends TestCase {
	public function testALeaseIsHeldByItsWorkerAndOpenUntilItsEnd(): void {
		$lease = WorkerLease::from('a', 100);

		$this->assertTrue($lease->heldBy('a'));
		$this->assertFalse($lease->heldBy('b'));
		$this->assertSame(100 + WorkerLease::SECONDS, $lease->until);
		$this->assertTrue($lease->openAt(99 + WorkerLease::SECONDS));
		$this->assertFalse($lease->openAt(100 + WorkerLease::SECONDS));
	}

	public function testTheStoredFormIsReadBackAndNoLeaseIsNull(): void {
		$lease = new WorkerLease('a', 5);

		$this->assertSame(['token' => 'a', 'until' => 5], $lease->toArray());
		$this->assertEquals($lease, WorkerLease::fromStored($lease->toArray()));
		$this->assertNull(WorkerLease::fromStored(null));
	}

	/** @return array<string, array{mixed}> */
	public static function malformed(): array {
		return ['no list' => ['a'], 'no time' => [['token' => 'a']], 'no token' => [['until' => 5]], 'a text time' => [['token' => 'a', 'until' => '5']]];
	}

	#[DataProvider('malformed')]
	public function testAMalformedLeaseIsRefused(mixed $stored): void {
		$this->expectException(\UnexpectedValueException::class);
		$this->expectExceptionMessage('A stored lease lacks a field');
		WorkerLease::fromStored($stored);
	}
}
