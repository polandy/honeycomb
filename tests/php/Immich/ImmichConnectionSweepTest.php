<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Domain\CopyRecord;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Immich\AlbumDone;
use OCA\Honeycomb\Immich\AssetDecision;
use OCA\Honeycomb\Immich\AssetKind;
use OCA\Honeycomb\Immich\Connections;
use OCA\Honeycomb\Immich\ConnectionsFileShape;
use OCA\Honeycomb\Immich\ImmichClient;
use OCA\Honeycomb\Immich\ImmichConnectionFingerprints;
use OCA\Honeycomb\Immich\ImmichConnectionSweep;
use OCA\Honeycomb\Immich\ImmichPosition;
use OCA\Honeycomb\Immich\ImmichSearchFilter;
use OCA\Honeycomb\Immich\ImmichVanishedAssets;
use OCA\Honeycomb\Tests\Service\AppConfigStub;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeCopyRecordStore;
use OCP\AppFramework\Utility\ITimeFactory;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ImmichConnectionSweepTest extends TestCase {
	use AppConfigStub;
	use FakeImmichServer;

	private const string PATH = '/run/secrets/honeycomb/connections.json';
	private const string ASSET = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
	private const string OTHER = '1a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
	private const string GONE = '2a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

	private FakeLocalFiles $files;
	private FakeImmichDecisionStore $store;
	private FakeImmichPositionStore $positions;
	private FakeImmichLibrary $library;
	private FakeImmichRetiredStore $retired;
	private FakeAlbumDoneStore $albumDone;
	private FakeCopyRecordStore $copies;
	private string $configured = self::PATH;
	private string $account = 'account-1';
	private int $now = 1_796_000_000;

	#[\Override]
	protected function setUp(): void {
		$this->files = new FakeLocalFiles();
		$this->library = new FakeImmichLibrary();
		$this->library->add(self::ASSET, 1_795_000_000);
		$this->immichRoute('POST /search/metadata', fn (array $options): array => $this->library->search($options));
		$this->immichRoute('GET /users/me', fn (): array => [200, json_encode(['id' => $this->account, 'name' => 'Alice'], JSON_THROW_ON_ERROR), 'application/json']);
		foreach (['alice-phone', 'alice-removed', 'handed-over'] as $id) {
			$this->files->files["/run/secrets/honeycomb/$id.key"] = 'key';
		}
		$this->files->files[self::PATH] = json_encode(['version' => 1, 'connections' => [
			$this->entry('alice-phone', 'alice'),
			$this->entry('handed-over', 'bob'),
		]], JSON_THROW_ON_ERROR);
		$this->store = new FakeImmichDecisionStore();
		$this->decide('alice', 'alice-phone');
		$this->decide('alice', 'alice-removed');
		$this->decide('alice', 'handed-over');
		$this->positions = new FakeImmichPositionStore();
		$this->retired = new FakeImmichRetiredStore();
		$this->albumDone = new FakeAlbumDoneStore();
		$this->albumDone->put('alice', 'alice-phone', 'iceland', new AlbumDone(1, 2));
		$this->albumDone->put('alice', 'alice-removed', 'iceland', new AlbumDone(1, 2));
		$this->copies = new FakeCopyRecordStore();
		$this->copies->put('alice', 'alice-phone', [new CopyRecord('a1', 'a1', 1, 7, 3, 'c', 'e', false)], 1);
		$this->copies->put('alice', 'alice-removed', [new CopyRecord('a1', 'a1', 1, 8, 3, 'c', 'e', false)], 1);
		foreach (['alice-phone', 'alice-removed', 'handed-over'] as $connectionId) {
			$this->positions->save('alice', new ImmichPosition($connectionId, self::ASSET, 1_795_000_000, 1, 2, 1_795_000_000));
		}
	}

	// spec: IMMICH-003.10
	public function testRowsOfAConnectionTheFileNoLongerNamesForTheirUserAreRemoved(): void {
		$this->sweep()->sweep();
		$this->now += ImmichConnectionSweep::RETIRED_GRACE_SECONDS;

		$this->assertSame(2, $this->sweep()->sweep());

		$this->assertSame(['alice-phone/' . self::ASSET], array_keys($this->store->rows));
	}

	// spec: IMMICH-005.45
	public function testTheAlbumStatusesOfAConnectionGoneFromTheFileGoWithItsRowsAfterTheGracePeriod(): void {
		$this->sweep()->sweep();
		$this->assertCount(2, $this->albumDone->rows);
		$this->now += ImmichConnectionSweep::RETIRED_GRACE_SECONDS;

		$this->sweep()->sweep();

		$this->assertSame(['alice/alice-phone/iceland'], array_keys($this->albumDone->rows));
	}

	// spec: IMMICH-009.20
	public function testTheCopyRecordsOfAConnectionGoneFromTheFileGoAfterTheGracePeriod(): void {
		$this->sweep()->sweep();
		$this->assertCount(2, $this->copies->rows);
		$this->now += ImmichConnectionSweep::RETIRED_GRACE_SECONDS;

		$this->sweep()->sweep();

		$this->assertSame(['alice/alice-phone/a1'], array_keys($this->copies->rows));
	}

	// spec: IMMICH-009.20, IMMICH-005.45
	public function testAConnectionGoneWithOnlyACopyRecordOrAnAlbumStatusKeepsItForTheGracePeriod(): void {
		$this->keepOnlyThePhone();
		unset($this->albumDone->rows['alice/alice-removed/iceland']);
		$this->albumDone->put('alice', 'alice-old', 'iceland', new AlbumDone(1, 2));

		$this->sweep()->sweep();
		$this->now += ImmichConnectionSweep::RETIRED_GRACE_SECONDS - 1;
		$this->sweep()->sweep();

		$this->assertSame(['alice/alice-phone/a1', 'alice/alice-removed/a1'], array_keys($this->copies->rows));
		$this->assertSame(['alice/alice-phone/iceland', 'alice/alice-old/iceland'], array_keys($this->albumDone->rows));
		$this->now++;

		$this->sweep()->sweep();

		$this->assertSame(['alice/alice-phone/a1'], array_keys($this->copies->rows));
		$this->assertSame(['alice/alice-phone/iceland'], array_keys($this->albumDone->rows));
		$this->assertSame([], $this->retired->rows);
	}

	// spec: IMMICH-005.45
	public function testNoAlbumStatusIsDroppedWhileTheFileIsBroken(): void {
		$this->files->files[self::PATH] = '{broken';

		$this->sweep()->sweep();

		$this->assertCount(2, $this->albumDone->rows);
	}

	// spec: IMMICH-003.18
	public function testThePositionOfAConnectionTheFileNoLongerNamesForItsUserGoesWithItsRows(): void {
		$this->sweep()->sweep();
		$this->now += ImmichConnectionSweep::RETIRED_GRACE_SECONDS;
		$this->sweep()->sweep();

		$this->assertSame(['alice-phone'], array_keys($this->positions->rows['alice']));
	}

	// spec: IMMICH-003.32
	public function testAConnectionFirstFoundGoneKeepsItsRowsAndPositionAndIsRecorded(): void {
		$this->assertSame(0, $this->sweep()->sweep());

		$this->assertCount(3, $this->store->rows);
		$this->assertCount(3, $this->positions->rows['alice']);
		$this->assertSame(['alice' => ['alice-removed' => $this->now, 'handed-over' => $this->now]], $this->retired->rows);
	}

	// spec: IMMICH-003.32
	public function testWithinTheGracePeriodTheRowsStayAndTheFirstTimeIsKept(): void {
		$first = $this->now;
		$this->sweep()->sweep();
		$this->now += ImmichConnectionSweep::RETIRED_GRACE_SECONDS - 1;

		$this->assertSame(0, $this->sweep()->sweep());

		$this->assertCount(3, $this->store->rows);
		$this->assertCount(3, $this->positions->rows['alice']);
		$this->assertSame(['alice' => ['alice-removed' => $first, 'handed-over' => $first]], $this->retired->rows);
	}

	// spec: IMMICH-003.32
	public function testAfterTheGracePeriodTheRowsThePositionAndTheRecordGo(): void {
		$this->sweep()->sweep();
		$this->now += ImmichConnectionSweep::RETIRED_GRACE_SECONDS;

		$this->assertSame(2, $this->sweep()->sweep());

		$this->assertSame(['alice-phone/' . self::ASSET], array_keys($this->store->rows));
		$this->assertSame(['alice-phone'], array_keys($this->positions->rows['alice']));
		$this->assertSame([], $this->retired->rows);
	}

	// spec: IMMICH-003.32
	public function testAConnectionBackInTheFileLosesItsRecordAndKeepsItsRows(): void {
		$this->sweep()->sweep();
		$this->files->files[self::PATH] = json_encode(['version' => 1, 'connections' => [
			$this->entry('alice-phone', 'alice'),
			$this->entry('alice-removed', 'alice'),
			$this->entry('handed-over', 'bob'),
		]], JSON_THROW_ON_ERROR);

		$this->assertSame(0, $this->sweep()->sweep());
		$this->assertSame(['alice' => ['handed-over' => $this->now]], $this->retired->rows);
		$this->now += ImmichConnectionSweep::RETIRED_GRACE_SECONDS;

		$this->assertSame(1, $this->sweep()->sweep());
		$this->assertSame(['alice-phone/' . self::ASSET, 'alice-removed/' . self::ASSET], array_keys($this->store->rows));
	}

	// spec: IMMICH-003.32
	public function testARecordWithoutRowsGoes(): void {
		$this->sweep()->sweep();
		unset($this->store->rows['alice-removed/' . self::ASSET], $this->positions->rows['alice']['alice-removed'], $this->albumDone->rows['alice/alice-removed/iceland'], $this->copies->rows['alice/alice-removed/a1']);

		$this->sweep()->sweep();

		$this->assertSame(['alice' => ['handed-over' => $this->now]], $this->retired->rows);
	}

	// spec: IMMICH-003.32
	public function testChangingAConnectionAndRunningTheDailyJobOnceRemovesNoDecisionRow(): void {
		$this->sweep()->sweep();
		$this->files->files['/run/secrets/honeycomb/alice-phone-moved.key'] = 'key';
		$this->files->files[self::PATH] = json_encode(['version' => 1, 'connections' => [
			['url' => 'http://immich-moved:2283'] + $this->entry('alice-phone-moved', 'alice'),
			$this->entry('handed-over', 'bob'),
		]], JSON_THROW_ON_ERROR);

		$this->assertSame(0, $this->sweep()->sweep());

		$this->assertCount(3, $this->store->rows);
		$this->assertArrayHasKey('alice-phone', $this->retired->rows['alice']);
	}

	/** @return array<string, array{string, ?string}> */
	public static function brokenFiles(): array {
		return [
			'not configured' => ['', null],
			'missing' => [self::PATH . '.gone', null],
			'invalid' => [self::PATH, '{"version": 1, "connections": [{"id": "x"}]}'],
		];
	}

	// spec: IMMICH-003.11
	#[DataProvider('brokenFiles')]
	public function testABrokenFileSweepsNothing(string $configured, ?string $content): void {
		$this->configured = $configured;
		if ($content !== null) {
			$this->files->files[self::PATH] = $content;
		}

		$this->assertSame(0, $this->sweep()->sweep());

		$this->assertCount(3, $this->store->rows);
		$this->assertCount(3, $this->positions->rows['alice']);
		$this->assertSame([], $this->retired->rows);
	}

	// spec: IMMICH-003.12
	public function testTheRowOfAnAssetImmichNoLongerHoldsIsRemovedButTrashedAndArchivedOnesStay(): void {
		$this->keepOnlyThePhone();
		$this->library->add(self::OTHER, 1_795_000_001, 0, ['trashedAt' => '2026-11-19T09:00:00.000Z']);
		$this->decide('alice', 'alice-phone', self::OTHER);
		$this->decide('alice', 'alice-phone', self::GONE);

		$this->assertSame(0, $this->sweep()->sweep());
		$this->assertArrayHasKey('alice-phone/' . self::GONE, $this->store->rows);
		$this->now += 7 * 86_400;

		$this->assertSame(1, $this->sweep()->sweep());
		$this->assertSame(['alice-phone/' . self::ASSET, 'alice-phone/' . self::OTHER], array_keys($this->store->rows));
	}

	// spec: IMMICH-003.12
	public function testAnImmichThatCannotBeReachedKeepsItsRowsAndTheOthersAreStillChecked(): void {
		$this->decide('alice', 'alice-phone', self::GONE);
		$this->decide('bob', 'handed-over', self::GONE);
		$this->files->files['/run/secrets/honeycomb/alice-phone.key'] = 'down';
		$this->immichRoute('POST /search/metadata', fn (array $options): array => $this->keyOfLastRequest() === 'down' ? [500, '{}', 'application/json'] : $this->library->search($options));

		$this->sweep()->sweep();

		$this->assertArrayHasKey('alice-phone/' . self::GONE, $this->store->rows);
		$this->assertArrayNotHasKey('alice-phone/' . self::GONE, $this->store->missingSince);
		$this->assertArrayHasKey('handed-over/' . self::GONE, $this->store->missingSince);
	}

	// spec: IMMICH-003.29
	public function testAnUnchangedConnectionAndAFirstSightKeepTheirRows(): void {
		$this->keepOnlyThePhone();
		$this->sweep()->sweep();
		$this->sweep()->sweep();

		$this->assertSame(['alice-phone/' . self::ASSET], array_keys($this->store->rows));
		$this->assertSame(['alice-phone'], array_keys($this->positions->rows['alice']));
	}

	// spec: IMMICH-003.29
	public function testAConnectionWhoseAccountChangedLosesItsRowsAndPositionAndKeepsTheNewAccount(): void {
		$this->keepOnlyThePhone();
		$this->sweep()->sweep();
		$this->account = 'account-2';

		$this->assertSame(1, $this->sweep()->sweep());
		$this->assertSame([], $this->store->rows);
		$this->assertSame([], $this->positions->rows['alice']);

		$this->decide('alice', 'alice-phone');
		$this->sweep()->sweep();
		$this->assertSame(['alice-phone/' . self::ASSET], array_keys($this->store->rows));
	}

	// spec: IMMICH-003.29
	public function testAConnectionWhoseUrlChangedLosesItsRows(): void {
		$this->keepOnlyThePhone();
		$this->sweep()->sweep();
		$this->files->files[self::PATH] = str_replace('immich-server', 'other-server', $this->files->files[self::PATH]);

		$this->assertSame(1, $this->sweep()->sweep());
		$this->assertSame([], $this->store->rows);
	}

	// spec: IMMICH-003.29
	public function testAnAccountImmichCannotNameKeepsTheRowsAndTheOldFingerprint(): void {
		$this->keepOnlyThePhone();
		$this->sweep()->sweep();
		$this->immichRoute('GET /users/me', static fn (): array => [403, '{}', 'application/json']);
		$this->account = 'account-2';

		$this->sweep()->sweep();
		$this->assertCount(1, $this->store->rows);

		$this->immichRoute('GET /users/me', fn (): array => [200, json_encode(['id' => $this->account, 'name' => 'Alice'], JSON_THROW_ON_ERROR), 'application/json']);
		$this->assertSame(1, $this->sweep()->sweep());
	}

	/** Drops the seeded rows of the connections gone from the file, so a count shows only the rule under test. */
	private function keepOnlyThePhone(): void {
		unset($this->store->rows['alice-removed/' . self::ASSET], $this->store->rows['handed-over/' . self::ASSET], $this->positions->rows['alice']['alice-removed'], $this->positions->rows['alice']['handed-over']);
	}

	private function keyOfLastRequest(): string {
		$request = end($this->immichRequests);
		return $request === false ? '' : (string)($request['options']['headers']['x-api-key'] ?? '');
	}

	private function sweep(): ImmichConnectionSweep {
		$config = $this->appConfigStub();
		$config->setValueString('honeycomb', 'connections_file', $this->configured);
		$client = new ImmichClient($this->immichClients(), $this->files, new FakeLogger(), new FakeClock());
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->now);
		return new ImmichConnectionSweep(
			new Connections($config, $this->files, new ConnectionsFileShape(), new FakeLogger()),
			$this->store,
			$this->positions,
			new ImmichConnectionFingerprints($config, $client),
			new ImmichVanishedAssets($client, new ImmichSearchFilter(), $this->store, $time, new FakeLogger()),
			$this->retired,
			$this->albumDone,
			$this->copies,
			new FakeImmichConnectionRows($this->store, $this->positions, $this->albumDone, $this->copies),
			$time,
		);
	}

	private function decide(string $userId, string $connectionId, string $assetId = self::ASSET): void {
		$this->store->decide($userId, $connectionId, new AssetDecision($assetId, 1, null, Flag::Picked, false, 1_795_000_000, null, AssetKind::Photo, 'x'));
	}

	/** @return array<string, string> */
	private function entry(string $id, string $user): array {
		return ['id' => $id, 'user' => $user, 'label' => 'Phone', 'url' => 'http://immich-server:2283', 'keyFile' => "/run/secrets/honeycomb/$id.key"];
	}
}
