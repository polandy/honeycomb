<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Immich\AssetDecision;
use OCA\Honeycomb\Immich\AssetEntries;
use OCA\Honeycomb\Immich\AssetKind;
use OCA\Honeycomb\Immich\Connection;
use OCA\Honeycomb\Immich\DecidedPages;
use OCA\Honeycomb\Immich\ImmichClient;
use OCA\Honeycomb\Immich\ImmichCounts;
use OCA\Honeycomb\Immich\ImmichListing;
use OCA\Honeycomb\Immich\ImmichSearchFilter;
use OCA\Honeycomb\Immich\ImmichStatus;
use OCA\Honeycomb\Immich\ImmichWrite;
use OCA\Honeycomb\Immich\ImmichWriteCheck;
use OCA\Honeycomb\Immich\KindClassification;
use OCA\Honeycomb\Immich\ListingCursors;
use OCA\Honeycomb\Tests\FakeHmac;
use OCA\Honeycomb\Tests\Fixture;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeCopyRecordStore;
use OCA\Honeycomb\Tests\Service\ProtectsOriginals;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Security\ICrypto;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** The client against the pinned Immich schema (ADR 0044): what it sends, and the answers it reads. */
final class ImmichContractTest extends TestCase {
	use ClassifiesKinds;
	use FakeImmichServer;
	use ProtectsOriginals;
	use FakesWriteStats;

	private const string FIXTURES = __DIR__ . '/../../fixtures/immich/';
	private const string WRITTEN = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
	private const string RESTORED = '2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e';
	private const array ALL_FILTERS = [
		'takenAfter' => 1_793_491_200,
		'takenBefore' => 1_796_083_200,
		'devices' => ['Pixel 9 Pro', null],
		'kinds' => ['photo', 'live', 'video'],
		'flags' => ['unflagged'],
		'rating' => ['op' => 'atMost', 'value' => 3],
		'colourLabels' => [],
	];

	private OpenApiSchema $schema;

	#[\Override]
	protected function setUp(): void {
		$this->schema = new OpenApiSchema();
		$this->immichAnswers('GET /server/version', 200, $this->fixture('version.json'));
		$this->immichAnswers('GET /users/me', 200, $this->fixture('me.json'));
		$this->immichAnswers('POST /search/statistics', 200, $this->fixture('statistics.json'));
		$this->immichAnswers('POST /search/metadata', 200, $this->fixture('search-page.json'));
		$this->immichAnswers('GET /search/suggestions', 200, $this->fixture('suggestions.json'));
	}

	/** @return array<string, array{array<string, mixed>}> */
	public static function listings(): array {
		return ['no filter' => [[]], 'every filter' => [self::ALL_FILTERS], 'one device' => [['devices' => ['Pixel 9 Pro']]], 'one kind' => [['kinds' => ['video']]]];
	}

	/** @param array<string, mixed> $filters */
	#[DataProvider('listings')]
	public function testEverySearchTheListingSendsFitsTheSchema(array $filters): void {
		$listing = $this->listing();
		$first = $listing->page($this->connection(), $filters, null, 100);
		$this->assertNotNull($first['nextCursor']);
		$this->assertSame([], $this->schema->requestViolations('POST', '/search/metadata', $this->lastImmichBody('POST /search/metadata')));

		$listing->page($this->connection(), $filters, $first['nextCursor'], 100);
		$this->assertSame([], $this->schema->requestViolations('POST', '/search/metadata', $this->lastImmichBody('POST /search/metadata')));
	}

	public function testTheStatusCallsFitTheSchema(): void {
		$status = (new ImmichStatus($this->client(), new ImmichSearchFilter()))->of($this->connection());

		$this->assertSame(['state' => 'ok', 'account' => 'Alice', 'version' => '3.4.2', 'total' => 3660], $status);
		$this->assertSame([], $this->schema->requestViolations('POST', '/search/statistics', $this->lastImmichBody('POST /search/statistics')));
		$this->assertSame([], $this->schema->requestViolations('POST', '/search/metadata', $this->lastImmichBody('POST /search/metadata')));
	}

	public function testEveryStatisticsTheCountsSendFitsTheSchema(): void {
		$this->counts()->of($this->connection(), self::ALL_FILTERS, [['takenAfter' => 1_793_491_200, 'takenBefore' => null]]);

		$bodies = array_map(static fn (array $request): mixed => json_decode((string)($request['options']['body'] ?? 'null'), true, 512, JSON_THROW_ON_ERROR), array_values(array_filter($this->immichRequests, static fn (array $request): bool => str_ends_with($request['url'], '/search/statistics'))));
		$this->assertGreaterThan(5, count($bodies));
		$this->assertSame([], array_merge(...array_map(fn (mixed $body): array => $this->schema->requestViolations('POST', '/search/statistics', $body), $bodies)));
	}

	public function testTheSearchOfDecidedAssetsByIdFitsTheSchema(): void {
		$decisions = new FakeImmichDecisionStore();
		$decisions->decide('alice', 'alice-phone', new AssetDecision('0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d', 4, null, Flag::Picked, false, 1_795_000_000, 'Pixel 9 Pro', AssetKind::Photo, 'x'));

		$this->listing($decisions)->page($this->connection(), ['flags' => ['picked']], null, 100);

		$this->assertSame([], $this->schema->requestViolations('POST', '/search/metadata', $this->lastImmichBody('POST /search/metadata')));
	}

	public function testTheSearchesOfTheClassificationFitTheSchema(): void {
		foreach ([[null, null], [1_795_000_000, 1_700_000_000]] as [$changedSince, $takenFrom]) {
			$filter = (new ImmichSearchFilter())->changedUploads(1_796_000_000, $changedSince, $takenFrom);
			$body = ['filter' => $filter, 'orderBy' => ['field' => 'fileCreatedAt', 'direction' => 'asc'], 'size' => KindClassification::PAGE, 'withExif' => true, 'withStacked' => true];

			$this->assertSame([], $this->schema->requestViolations('POST', '/search/metadata', $body));
			$this->assertSame([], $this->schema->requestViolations('POST', '/search/statistics', ['filter' => $filter]));
		}
	}

	public function testTheSearchOfTheWriteCheckFitsTheSchema(): void {
		$this->immichAnswers('GET /albums', 200, $this->fixture('albums-of-asset.json'));
		$this->immichAnswers('GET /api-keys/me', 200, $this->fixture('api-key-me.json'));

		(new ImmichWriteCheck($this->client(), new ImmichSearchFilter()))->check($this->connection(), ['7e9a1c3d-5f7b-4d9e-8a1c-3d5f7b9e1a3c']);

		$this->assertSame([], $this->schema->requestViolations('POST', '/search/metadata', $this->lastImmichBody('POST /search/metadata')));
	}

	public function testEveryCallOfTheWriteFitsTheSchema(): void {
		$decisions = new FakeImmichDecisionStore();
		foreach ([self::WRITTEN, self::RESTORED] as $id) {
			$decisions->decide('alice', 'alice-phone', new AssetDecision($id, 4, null, Flag::Rejected, false, 1_795_000_000, null, AssetKind::Photo, 'x'));
		}
		$this->immichAnswers('DELETE /assets', 204);
		$this->immichAnswers('POST /trash/restore/assets', 200, ['count' => 1]);
		$this->immichAnswers('PUT /assets/' . self::RESTORED, 200, ['id' => self::RESTORED]);

		(new ImmichWrite($this->client(), $decisions, $time = $this->createStub(ITimeFactory::class), $this->writeStats($time, 1_795_000_000), $this->originalsGuard()))->write($this->connection(), [
			['assetId' => self::WRITTEN, 'trash' => true, 'immichRating' => null],
			['assetId' => self::RESTORED, 'restore' => true, 'unflag' => true, 'archived' => true, 'favorite' => false, 'rating' => -1, 'immichRating' => -1],
		]);

		$this->assertSame([], $this->schema->requestViolations('DELETE', '/assets', $this->lastImmichBody('DELETE /assets')));
		$this->assertSame([], $this->schema->requestViolations('POST', '/trash/restore/assets', $this->lastImmichBody('POST /trash/restore/assets')));
		$this->assertSame([], $this->schema->requestViolations('PUT', '/assets/{id}', $this->lastImmichBody('PUT /assets/' . self::RESTORED)));
	}

	/** @return array<string, array{string, string, string}> */
	public static function answers(): array {
		return [
			'a search page' => ['POST', '/search/metadata', 'search-page.json'],
			'the statistics' => ['POST', '/search/statistics', 'statistics.json'],
			'the version' => ['GET', '/server/version', 'version.json'],
			'the account' => ['GET', '/users/me', 'me.json'],
			'the camera models' => ['GET', '/search/suggestions', 'suggestions.json'],
			'the albums of an asset' => ['GET', '/albums', 'albums-of-asset.json'],
			'the key' => ['GET', '/api-keys/me', 'api-key-me.json'],
		];
	}

	#[DataProvider('answers')]
	public function testEveryAnswerFixtureFitsTheSchema(string $method, string $path, string $fixture): void {
		$this->assertSame([], $this->schema->responseViolations($method, $path, 200, $this->fixture($fixture)));
	}

	public function testTheSearchFixtureParsesIntoEntries(): void {
		$entries = $this->listing()->page($this->connection(), [], null, 100)['entries'];

		$this->assertSame(['photo', 'live', 'video', 'photo'], array_column($entries, 'kind'));
		$this->assertSame([null, null, 12.5, null], array_column($entries, 'duration'));
		$this->assertSame(3, $entries[3]['stackSize']);
	}

	public function testTheSchemaCheckCatchesAFieldImmichDoesNotKnow(): void {
		$body = ['filter' => ['libraryId' => ['eq' => null], 'kinds' => ['in' => ['IMAGE']]], 'size' => 2000, 'page' => 1];

		$this->assertSame(['$.filter.kinds is not in the schema', '$.size is out of range', '$.page is deprecated'], $this->schema->requestViolations('POST', '/search/metadata', $body));
	}

	private function fixture(string $name): mixed {
		return json_decode(Fixture::read(self::FIXTURES . $name), true, 512, JSON_THROW_ON_ERROR);
	}

	private function client(): ImmichClient {
		$files = new FakeLocalFiles();
		$files->files['/keys/alice-phone.key'] = 'key';
		return new ImmichClient($this->immichClients(), $files, new FakeLogger(), new FakeClock());
	}

	private function listing(FakeImmichDecisionStore $decisions = new FakeImmichDecisionStore()): ImmichListing {
		$crypto = $this->createStub(ICrypto::class);
		$crypto->method('calculateHMAC')->willReturnCallback(static fn (string $message): string => FakeHmac::of($message));
		$cursors = new ListingCursors($crypto);
		return new ImmichListing($this->client(), new ImmichSearchFilter(), $cursors, new AssetEntries(new FakeCopyRecordStore(), $this->classifiedKinds()), $this->time(), $decisions, new DecidedPages($this->client(), new ImmichSearchFilter(), $cursors, new AssetEntries(new FakeCopyRecordStore(), $this->classifiedKinds()), $decisions, $this->kindStore()), $this->classifiedKinds());
	}

	private function counts(): ImmichCounts {
		return new ImmichCounts($this->client(), new ImmichSearchFilter(), new FakeImmichDecisionStore(), $this->time(), $this->classifiedKinds(), new FakeCacheFactory());
	}

	private function time(): ITimeFactory {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(1_795_000_000);
		return $time;
	}

	private function connection(): Connection {
		return new Connection('alice-phone', 'alice', 'Phone', 'http://immich-server:2283', '/keys/alice-phone.key', false);
	}
}
