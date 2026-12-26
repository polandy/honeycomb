<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Support;

use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Support\UserJobLock;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class UserJobLockTest extends TestCase {
	private const int LONGEST_USER_ID = 64;

	private FakeLocks $locks;

	#[\Override]
	protected function setUp(): void {
		$this->locks = new FakeLocks();
	}

	/** The one key held while an action runs under `$key`. */
	private function heldKey(string $key): string {
		$held = (new UserJobLock($this->locks, new LockWait(new FakeClock())))->run($key, fn (): array => array_keys($this->locks->held));
		$this->assertCount(1, $held);
		$this->assertSame([], $this->locks->held);
		return (string)$held[0];
	}

	/** @return array<string, array{string}> */
	public static function prefixes(): array {
		return [
			'the scan' => ['honeycomb/selection-folders-scan-run/'],
			'the orphaned sidecars' => ['honeycomb/orphaned-trash-job/'],
			'the rejected pictures' => ['honeycomb/rejects-trash-run/'],
		];
	}

	#[DataProvider('prefixes')]
	public function testTheKeyOfTheLongestUserIdFitsTheDatabaseAndStaysTheUsersOwn(string $prefix): void {
		$anna = $this->heldKey($prefix . str_repeat('a', self::LONGEST_USER_ID));
		$other = $this->heldKey($prefix . str_repeat('a', self::LONGEST_USER_ID - 1) . 'b');

		$this->assertLessThanOrEqual(FakeLocks::KEY_LENGTH, strlen($anna));
		$this->assertNotSame($anna, $other);
		$this->assertSame($anna, $this->heldKey($prefix . str_repeat('a', self::LONGEST_USER_ID)));
	}

	public function testAKeyThatFitsStaysReadable(): void {
		$longest = str_pad('honeycomb/', FakeLocks::KEY_LENGTH, 'a');

		$this->assertSame($longest, $this->heldKey($longest));
		$this->assertNotSame($longest . 'a', $this->heldKey($longest . 'a'));
	}
}
