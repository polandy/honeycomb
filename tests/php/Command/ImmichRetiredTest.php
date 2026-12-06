<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Command;

use OCA\Honeycomb\Command\ImmichRetired;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Immich\AssetDecision;
use OCA\Honeycomb\Immich\AssetKind;
use OCA\Honeycomb\Tests\Immich\FakeImmichConnectionRows;
use OCA\Honeycomb\Tests\Immich\FakeImmichDecisionStore;
use OCA\Honeycomb\Tests\Immich\FakeImmichPositionStore;
use OCA\Honeycomb\Tests\Immich\FakeImmichRetiredStore;
use OCP\AppFramework\Utility\ITimeFactory;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Tester\CommandTester;

final class ImmichRetiredTest extends TestCase {
	private const int NOW = 1_796_000_000;
	private const int DAY = 86_400;

	private FakeImmichRetiredStore $retired;
	private FakeImmichDecisionStore $store;

	#[\Override]
	protected function setUp(): void {
		$this->retired = new FakeImmichRetiredStore();
		$this->store = new FakeImmichDecisionStore();
	}

	// spec: IMMICH-003.33
	public function testIsNamedForOcc(): void {
		$this->assertSame('honeycomb:immich:retired', $this->command()->getName());
	}

	// spec: IMMICH-003.33
	public function testListsEachRetiredConnectionWithItsRowsAndTheDaysLeft(): void {
		$this->retired->retire('alice', 'alice-old', self::NOW - 10 * self::DAY);
		$this->retired->retire('bob', 'bob-old', self::NOW - 30 * self::DAY);
		foreach (['0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', '1a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d'] as $assetId) {
			$this->store->decide('alice', 'alice-old', new AssetDecision($assetId, 1, null, Flag::Picked, false, 1, null, AssetKind::Photo, 'x'));
		}
		$tester = new CommandTester($this->command());

		$this->assertSame(Command::SUCCESS, $tester->execute([]));

		$this->assertStringContainsString('alice/alice-old: 2 decision rows, retired 2026-11-20, 20 days left', $tester->getDisplay());
		$this->assertStringContainsString('bob/bob-old: 0 decision rows, retired 2026-10-31, 0 days left', $tester->getDisplay());
	}

	// spec: IMMICH-003.33
	public function testAPartDayLeftCountsAsADay(): void {
		$this->retired->retire('alice', 'alice-old', self::NOW - 29 * self::DAY - 1);
		$tester = new CommandTester($this->command());

		$tester->execute([]);

		$this->assertStringContainsString('alice/alice-old: 0 decision rows, retired 2026-11-01, 1 day left', $tester->getDisplay());
	}

	// spec: IMMICH-003.33
	public function testSaysSoWhenNoConnectionIsRetired(): void {
		$tester = new CommandTester($this->command());

		$this->assertSame(Command::SUCCESS, $tester->execute([]));

		$this->assertSame("No retired Immich connections.\n", $tester->getDisplay());
	}

	private function command(): ImmichRetired {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(self::NOW);
		return new ImmichRetired($this->retired, new FakeImmichConnectionRows($this->store, new FakeImmichPositionStore()), $time);
	}
}
