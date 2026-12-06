<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Immich\AssetDecision;
use OCA\Honeycomb\Immich\AssetKind;
use OCA\Honeycomb\Immich\Connection;
use OCA\Honeycomb\Immich\ImmichClient;
use OCA\Honeycomb\Immich\ImmichSearchFilter;
use OCA\Honeycomb\Immich\ImmichVanishedAssets;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCP\AppFramework\Utility\ITimeFactory;
use PHPUnit\Framework\TestCase;

/** The daily sweep removes a decision only after its asset was missing for a week, and never on an implausible answer (IMMICH-003.30, .31). */
final class ImmichVanishedAssetsTest extends TestCase {
	use FakeImmichServer;

	private const int DAY = 86_400;
	private const int START = 1_796_000_000;

	private FakeImmichLibrary $library;
	private FakeImmichDecisionStore $store;
	private FakeLogger $logger;
	private int $now = self::START;

	#[\Override]
	protected function setUp(): void {
		$this->library = new FakeImmichLibrary();
		$this->store = new FakeImmichDecisionStore();
		$this->logger = new FakeLogger();
		$this->immichRoute('POST /search/metadata', fn (array $options): array => $this->library->search($options));
	}

	// spec: IMMICH-003.31
	public function testAnEmptyAnswerMarksAndRemovesNothingAndWarnsWithTheCounts(): void {
		$this->decideAssets(100, held: 0);

		$this->assertSame(0, $this->sweep());
		$this->now += 8 * self::DAY;
		$this->assertSame(0, $this->sweep());

		$this->assertSame([], $this->store->removed);
		$this->assertSame([], $this->store->missingSince);
		$this->assertSame(['warning', 'warning'], array_column($this->logger->lines, 'level'));
		$this->assertStringContainsString('alice-phone', $this->logger->lines[0]['line']);
		$this->assertStringContainsString('100 of 100', $this->logger->lines[0]['line']);
	}

	// spec: IMMICH-003.30
	public function testAMissingAssetIsMarkedAndKeepsItsRow(): void {
		$this->decideAssets(100, held: 97);

		$this->assertSame(0, $this->sweep());

		$this->assertSame([], $this->store->removed);
		$this->assertSame(self::marks(97, 100, self::START), $this->store->missingSince);
		$this->assertCount(100, $this->store->rows);
	}

	// spec: IMMICH-003.30
	public function testAnAssetMissingForAWeekIsRemoved(): void {
		$this->decideAssets(100, held: 97);
		$this->sweep();
		$this->now += 7 * self::DAY - 1;
		$this->assertSame(0, $this->sweep());

		$this->now += 1;

		$this->assertSame(3, $this->sweep());
		$this->assertSame([self::ids(97, 100)], $this->store->removed);
		$this->assertCount(97, $this->store->rows);
	}

	// spec: IMMICH-003.30
	public function testAnAssetFoundAgainIsClearedAndAFreshStreakStartsTheWeekAgain(): void {
		$this->decideAssets(100, held: 97);
		$this->sweep();
		$this->now += self::DAY;
		foreach (self::ids(97, 100) as $id) {
			$this->library->add($id, 1_795_000_000);
		}
		$this->sweep();
		$this->assertSame([], $this->store->missingSince);

		$this->library = new FakeImmichLibrary();
		foreach (self::ids(0, 97) as $id) {
			$this->library->add($id, 1_795_000_000);
		}
		$this->now += 7 * self::DAY;

		$this->assertSame(0, $this->sweep());
		$this->assertSame([], $this->store->removed);
		$this->assertSame(self::marks(97, 100, self::START + 8 * self::DAY), $this->store->missingSince);
	}

	// spec: IMMICH-003.31
	public function testMoreThanAFifthMissingMarksNothingButAFifthIsMarked(): void {
		$this->decideAssets(10, held: 7);
		$this->sweep();
		$this->assertSame([], $this->store->missingSince);

		$this->library->add(self::ids(7, 8)[0], 1_795_000_000);
		$this->sweep();

		$this->assertCount(2, $this->store->missingSince);
	}

	// spec: IMMICH-003.31
	public function testFewerThanTenRowsAreMarkedEvenWhenNoneIsListed(): void {
		$this->decideAssets(9, held: 0);

		$this->sweep();

		$this->assertCount(9, $this->store->missingSince);
		$this->assertSame([], $this->logger->lines);
	}

	// spec: IMMICH-003.31
	public function testTheShareIsTakenOverTheWholeRunNotOnePage(): void {
		$this->decideAssets(150, held: 125);

		$this->sweep();

		$this->assertCount(25, $this->store->missingSince);
	}

	// spec: IMMICH-003.31
	public function testAnItemWithoutAStringIdChangesNothing(): void {
		$this->decideAssets(3, held: 3);
		$this->store->missingSince['alice-phone/' . self::ids(0, 1)[0]] = self::START - 8 * self::DAY;
		$this->immichAnswers('POST /search/metadata', 200, ['assets' => ['items' => [['id' => 5]], 'nextCursor' => null]]);

		$this->assertSame(0, $this->sweep());

		$this->assertSame([], $this->store->removed);
		$this->assertCount(1, $this->store->missingSince);
		$this->assertSame(['warning'], array_column($this->logger->lines, 'level'));
		$this->assertStringContainsString('alice-phone', $this->logger->lines[0]['line']);
	}

	// spec: IMMICH-003.31
	public function testAnErrorAnswerChangesNothing(): void {
		$this->decideAssets(3, held: 0);
		$this->immichAnswers('POST /search/metadata', 500);

		$this->assertSame(0, $this->sweep());

		$this->assertSame([], $this->store->removed);
		$this->assertSame([], $this->store->missingSince);
	}

	// spec: IMMICH-003.30
	public function testADatabaseErrorWhileMarkingEndsTheRunWithNothingRemoved(): void {
		$this->decideAssets(100, held: 97);
		$this->sweep();
		$this->now += 8 * self::DAY;
		$this->store->markMissingFails = true;

		$this->assertSame(0, $this->sweep());

		$this->assertSame([], $this->store->removed);
		$this->assertCount(100, $this->store->rows);
		$this->assertSame(['error'], array_column($this->logger->lines, 'level'));
		$this->assertStringContainsString('alice-phone', $this->logger->lines[0]['line']);
	}

	private function sweep(): int {
		$files = new FakeLocalFiles();
		$files->files['/keys/alice-phone.key'] = 'key';
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->now);
		$client = new ImmichClient($this->immichClients(), $files, new FakeLogger(), new FakeClock());
		return (new ImmichVanishedAssets($client, new ImmichSearchFilter(), $this->store, $time, $this->logger))
			->sweep(new Connection('alice-phone', 'alice', 'Phone', 'http://immich-server:2283', '/keys/alice-phone.key', false));
	}

	/** Decides the count of assets as alice's, the first of them held by Immich. */
	private function decideAssets(int $count, int $held): void {
		foreach (self::ids(0, $count) as $index => $id) {
			$this->store->decide('alice', 'alice-phone', new AssetDecision($id, 1, null, Flag::Picked, false, 1_795_000_000, null, AssetKind::Photo, 'x'));
			if ($index < $held) {
				$this->library->add($id, 1_795_000_000);
			}
		}
	}

	/** @return array<string, int> the missing marks of the assets from the first index up to the last, exclusive */
	private static function marks(int $from, int $to, int $since): array {
		return array_fill_keys(array_map(static fn (string $id): string => "alice-phone/$id", self::ids($from, $to)), $since);
	}

	/** @return list<string> asset ids in ascending order, from the first index up to the last, exclusive */
	private static function ids(int $from, int $to): array {
		return array_map(static fn (int $index): string => sprintf('%08x-4e5f-4a6b-8c7d-9e0f1a2b3c4d', $index), $from < $to ? range($from, $to - 1) : []);
	}
}
