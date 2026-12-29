<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Immich\AlbumDone;
use OCA\Honeycomb\Immich\Connection;
use OCA\Honeycomb\Immich\ImmichAlbumDone;
use OCA\Honeycomb\Immich\ImmichClient;
use OCA\Honeycomb\Immich\ImmichCounts;
use OCA\Honeycomb\Immich\ImmichError;
use OCA\Honeycomb\Immich\ImmichSearchFilter;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCP\AppFramework\Utility\ITimeFactory;
use PHPUnit\Framework\TestCase;

final class ImmichAlbumDoneTest extends TestCase {
	use AssertsImmichFailure;
	use ClassifiesKinds;
	use FakeImmichServer;

	private const int NOW = 1_795_000_000;
	private const string ICELAND = 'a1b2c3d4-0000-4000-8000-000000000001';
	private const string OTHER = 'a1b2c3d4-0000-4000-8000-000000000002';

	private FakeImmichLibrary $library;
	private FakeAlbumDoneStore $store;

	#[\Override]
	protected function setUp(): void {
		$this->library = new FakeImmichLibrary();
		$this->library->albums = [self::ICELAND => 'Iceland', self::OTHER => 'Best of 2024'];
		for ($n = 1; $n <= 3; $n++) {
			$this->library->add(sprintf('00000000-0000-4000-8000-%012d', $n), self::NOW - $n * 3_600, 0, ['albums' => [self::ICELAND]]);
		}
		$this->immichRoute('POST /search/statistics', fn (array $options): array => $this->library->statistics($options));
		$this->immichRoute('POST /search/metadata', fn (array $options): array => $this->library->search($options));
		$this->immichRoute('GET /albums', fn (array $options): array => $this->library->album($options));
		$this->store = new FakeAlbumDoneStore();
	}

	// spec: IMMICH-005.12
	public function testMarkingStoresTheTimeAndTheAssetsNowAndWritesNothingToImmich(): void {
		$done = $this->service()->mark($this->connection(), self::ICELAND, null);

		$this->assertSame(['at' => self::NOW, 'assets' => 3], $done);
		$this->assertEquals(new AlbumDone(self::NOW, 3), $this->store->rows['alice/alice-phone/' . self::ICELAND]);
		$this->assertSame([], array_filter($this->immichRequests, static fn (array $request): bool => in_array($request['method'], ['PUT', 'DELETE', 'PATCH'], true)));
	}

	// spec: IMMICH-005.13
	public function testMarkingTwiceReplacesTheStatus(): void {
		$this->store->put('alice', 'alice-phone', self::ICELAND, new AlbumDone(5, 1));

		$this->service()->mark($this->connection(), self::ICELAND, null);

		$this->assertEquals([new AlbumDone(self::NOW, 3)], array_values($this->store->rows));
	}

	// spec: IMMICH-005.12
	public function testMarkingKeepsTheCountTheUserSawWhenGiven(): void {
		$this->assertSame(['at' => self::NOW, 'assets' => 40], $this->service()->mark($this->connection(), self::ICELAND, 40));
	}

	// spec: IMMICH-005.17
	public function testMarkingAnAlbumImmichDoesNotHoldIsUnknownAndStoresNothing(): void {
		$this->assertFailsWith(ImmichError::UnknownAlbum, fn () => $this->service()->mark($this->connection(), 'a1b2c3d4-0000-4000-8000-000000000009', null));
		$this->assertSame([], $this->store->rows);
	}

	// spec: IMMICH-005.41
	public function testMarkingNeedsNoImmichWhenTheCountIsGiven(): void {
		$this->immichDown('GET /albums');

		$this->assertSame(['at' => self::NOW, 'assets' => 12], $this->service()->mark($this->connection(), self::ICELAND, 12));
		$this->assertCount(1, $this->store->rows);
	}

	// spec: IMMICH-005.41
	public function testMarkingWithoutACountAndWithoutImmichFailsAsTheState(): void {
		$this->immichDown('GET /albums');

		$this->assertFailsWith(ImmichError::Unreachable, fn () => $this->service()->mark($this->connection(), self::ICELAND, null));
		$this->assertSame([], $this->store->rows);
	}

	public function testAMalformedAlbumOrCountIsABadRequestThatStoresNothing(): void {
		$this->assertFailsWith(ImmichError::Request, fn () => $this->service()->mark($this->connection(), 'iceland', null));
		$this->assertFailsWith(ImmichError::Request, fn () => $this->service()->mark($this->connection(), self::ICELAND, -1));
		$this->assertFailsWith(ImmichError::Request, fn () => $this->service()->mark($this->connection(), self::ICELAND, '3'));
		$this->assertSame([], $this->store->rows);
	}

	// spec: IMMICH-005.14
	public function testReopeningRemovesTheStatusAndAlsoOfAnAlbumNeverMarked(): void {
		$this->store->put('alice', 'alice-phone', self::ICELAND, new AlbumDone(5, 1));

		$this->service()->reopen($this->connection(), self::ICELAND);
		$this->service()->reopen($this->connection(), self::OTHER);

		$this->assertSame([], $this->store->rows);
	}

	// spec: IMMICH-005.17
	public function testReopeningAnAlbumImmichDoesNotHoldStillRemovesItsStatus(): void {
		$gone = 'a1b2c3d4-0000-4000-8000-000000000009';
		$this->store->put('alice', 'alice-phone', $gone, new AlbumDone(5, 1));

		$this->service()->reopen($this->connection(), $gone);

		$this->assertSame([], $this->store->rows);
	}

	// spec: IMMICH-005.16
	public function testDoneIsPerUser(): void {
		$this->service()->mark($this->connection(), self::ICELAND, null);

		$bob = new Connection('alice-phone', 'bob', 'Phone', 'http://immich-server:2283', '/keys/alice-phone.key', false);
		$this->assertNull($this->service()->summary($bob, self::ICELAND)['done']);
		$this->assertSame(['at' => self::NOW, 'assets' => 3], $this->service()->summary($this->connection(), self::ICELAND)['done']);
	}

	// spec: IMMICH-005.15
	public function testTheSummaryCarriesTheStatusAndNeverANegativeNewCount(): void {
		$this->store->put('alice', 'alice-phone', self::ICELAND, new AlbumDone(100, 40));

		$summary = $this->service()->summary($this->connection(), self::ICELAND);

		$this->assertSame(['at' => 100, 'assets' => 40], $summary['done']);
		$this->assertSame(3, $summary['assetCount']);
	}

	// spec: IMMICH-005.19
	public function testTheTallyCountsTheDoneAlbumsImmichStillHolds(): void {
		$this->store->put('alice', 'alice-phone', self::ICELAND, new AlbumDone(1, 3));
		$this->store->put('alice', 'alice-phone', 'a1b2c3d4-0000-4000-8000-000000000009', new AlbumDone(1, 3));
		$this->store->put('alice', 'alice-other', self::OTHER, new AlbumDone(1, 3));

		$this->assertSame(['done' => 1, 'albums' => 2], $this->service()->tally($this->connection()));
	}

	// spec: IMMICH-005.43
	public function testTheTallyOfAnUnreachableConnectionFailsAsTheState(): void {
		$this->immichDown('GET /albums');

		$this->assertFailsWith(ImmichError::Unreachable, fn () => $this->service()->tally($this->connection()));
	}

	private function service(): ImmichAlbumDone {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(self::NOW);
		$files = new FakeLocalFiles();
		$files->files['/keys/alice-phone.key'] = 'key';
		$client = new ImmichClient($this->immichClients(), $files, new FakeLogger(), new FakeClock());
		return new ImmichAlbumDone($client, new ImmichCounts($client, new ImmichSearchFilter(), new FakeImmichDecisionStore(), $time, $this->classifiedKinds(), new FakeCacheFactory()), $this->store, $time);
	}

	private function connection(): Connection {
		return new Connection('alice-phone', 'alice', 'Phone', 'http://immich-server:2283', '/keys/alice-phone.key', false);
	}
}
