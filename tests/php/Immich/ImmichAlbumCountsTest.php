<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Domain\ColourLabel;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Immich\AssetDecision;
use OCA\Honeycomb\Immich\AssetKind;
use OCA\Honeycomb\Immich\Connection;
use OCA\Honeycomb\Immich\ImmichClient;
use OCA\Honeycomb\Immich\ImmichCounts;
use OCA\Honeycomb\Immich\ImmichError;
use OCA\Honeycomb\Immich\ImmichSearchFilter;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCP\AppFramework\Utility\ITimeFactory;
use PHPUnit\Framework\TestCase;

final class ImmichAlbumCountsTest extends TestCase {
	use AssertsImmichFailure;
	use ClassifiesKinds;
	use FakeImmichServer;

	private const int NOW = 1_795_000_000;
	private const int HOUR = 3_600;
	private const int MONTH = 30 * 86_400;
	private const array PERIODS = [['takenAfter' => self::NOW - self::MONTH, 'takenBefore' => null], ['takenAfter' => null, 'takenBefore' => self::NOW - self::MONTH]];
	private const string ICELAND = 'a1b2c3d4-0000-4000-8000-000000000001';

	private FakeImmichLibrary $library;
	private FakeImmichDecisionStore $decisions;

	#[\Override]
	protected function setUp(): void {
		$this->library = new FakeImmichLibrary();
		$this->library->albums = [self::ICELAND => 'Iceland'];
		$iceland = ['albums' => [self::ICELAND]];
		$this->library->add(self::id(1), self::NOW - self::MONTH - 10 * 86_400, 0, $iceland);
		$this->library->add(self::id(2), self::NOW - self::HOUR, 0, ['livePhotoVideoId' => 'motion-part', ...$iceland]);
		$this->library->add(self::id(3), self::NOW - 2 * self::HOUR, 0, ['type' => 'VIDEO', 'duration' => 3000]);
		$this->library->add(self::id(4), self::NOW - 3 * self::HOUR, 0, ['exifInfo' => ['model' => 'Pixel 7'], ...$iceland]);
		$this->library->add(self::id(5), self::NOW - 4 * self::HOUR, 0, ['exifInfo' => ['model' => null]]);
		$this->immichRoute('POST /search/statistics', fn (array $options): array => $this->library->statistics($options));
		$this->immichRoute('POST /search/metadata', fn (array $options): array => $this->library->search($options));
		$this->immichRoute('GET /albums', fn (array $options): array => $this->library->album($options));
		$this->immichAnswers('GET /search/suggestions', 200, ['Pixel 9 Pro', 'Pixel 7', 'Canon EOS R5']);
		$this->decisions = new FakeImmichDecisionStore();
		$this->decide(1, Flag::Picked, 4, ColourLabel::Red, AssetKind::Photo, self::NOW - self::MONTH - 10 * 86_400);
		$this->decide(2, Flag::Rejected, 0, null, AssetKind::Live, self::NOW - self::HOUR);
		$this->decide(3, Flag::Picked, 5, ColourLabel::Blue, AssetKind::Video, self::NOW - 2 * self::HOUR);
		$this->decide(4, Flag::Unflagged, 2, null, AssetKind::Photo, self::NOW - 3 * self::HOUR, 'Pixel 7');
		$this->decide(5, Flag::Rejected, 0, null, AssetKind::Photo, self::NOW - 4 * self::HOUR, null);
	}

	// spec: IMMICH-005.23
	public function testTheNumbersAreThoseOfTheAlbumsAssetsAndTheirDecisions(): void {
		$this->assertSame([
			'total' => 3, 'undecided' => 1, 'decided' => 2, 'matching' => 3,
			'flags' => ['picked' => 1, 'rejected' => 1, 'unflagged' => 1],
			'ratings' => ['0' => 1, '1' => 0, '2' => 1, '3' => 0, '4' => 1, '5' => 0],
			'colourLabels' => ['red' => 1],
			'devices' => [['model' => 'Pixel 9 Pro', 'count' => 2], ['model' => 'Pixel 7', 'count' => 1], ['model' => null, 'count' => 0]],
			'kinds' => ['photo' => 2, 'live' => 1, 'video' => 0, 'screenshot' => null, 'messenger' => null],
			'periods' => [2, 1],
		], $this->counts([], self::PERIODS, self::ICELAND));
	}

	// spec: IMMICH-005.23
	public function testTheDecisionFiltersCountWithinTheAlbum(): void {
		$counts = $this->counts(['flags' => ['picked'], 'kinds' => ['photo']], [], self::ICELAND);

		$this->assertSame([2, 1, ['picked' => 1, 'rejected' => 0, 'unflagged' => 1]], [$counts['total'], $counts['matching'], $counts['flags']]);
	}

	// spec: IMMICH-005.23
	public function testTheLibraryKeepsItsNumbersAndAsksForNoAlbum(): void {
		$counts = $this->counts([], self::PERIODS, null);

		$this->assertSame([5, ['picked' => 2, 'rejected' => 2, 'unflagged' => 1]], [$counts['total'], $counts['flags']]);
		$routes = array_unique(array_map(fn (array $request): string => $request['method'] . ' ' . $this->immichPath($request['url']), $this->immichRequests));
		$this->assertSame(['POST /search/statistics', 'GET /search/suggestions'], array_values($routes));
		$this->assertArrayNotHasKey('albumIds', $this->statisticsFilter());
	}

	public function testEveryStatisticsCallOfAnAlbumAsksForIt(): void {
		$this->counts(['devices' => ['Pixel 7']], self::PERIODS, self::ICELAND);

		$filters = array_map(static function (array $request): mixed {
			/** @var mixed $body */
			$body = json_decode((string)($request['options']['body'] ?? 'null'), true, 512, JSON_THROW_ON_ERROR);
			return is_array($body) && is_array($body['filter']) ? $body['filter']['albumIds'] ?? null : null;
		}, array_values(array_filter($this->immichRequests, static fn (array $request): bool => str_ends_with($request['url'], '/search/statistics'))));
		$this->assertNotSame([], $filters);
		$this->assertSame(array_fill(0, count($filters), ['any' => [self::ICELAND]]), $filters);
	}

	// spec: IMMICH-005.36
	public function testTheMembersOfALargeAlbumArePagedFromImmich(): void {
		foreach (range(6, 1006) as $n) {
			$this->library->add(self::id($n), self::NOW - self::HOUR - $n, 0, ['albums' => [self::ICELAND]]);
		}
		$this->decide(1006, Flag::Picked, 0, null, AssetKind::Photo, self::NOW - self::HOUR - 1006);

		$counts = $this->counts([], [], self::ICELAND);

		$this->assertSame([1004, ['picked' => 2, 'rejected' => 1, 'unflagged' => 1001]], [$counts['total'], $counts['flags']]);
	}

	// spec: IMMICH-005.42
	public function testAnAlbumImmichNoLongerHoldsIsUnknownAndNothingIsCounted(): void {
		unset($this->library->albums[self::ICELAND]);

		$this->assertFailsWith(ImmichError::UnknownAlbum, fn () => $this->counts([], self::PERIODS, self::ICELAND));
		$this->assertSame(['/api/albums'], array_map(static fn (array $request): string => (string)parse_url($request['url'], PHP_URL_PATH), $this->immichRequests));
	}

	// spec: IMMICH-005.43
	public function testAnUnreachableImmichIsUnreachableForAnAlbum(): void {
		$this->immichDown('POST /search/statistics');

		$this->assertFailsWith(ImmichError::Unreachable, fn () => $this->counts([], [], self::ICELAND));
	}

	// spec: IMMICH-005.8
	public function testTheSummaryCountsTheAlbumsAssetsAndTheirDecisions(): void {
		$this->assertSame(['assetCount' => 3, 'picked' => 1, 'rejected' => 1, 'undecided' => 1, 'newestAt' => self::NOW - self::HOUR], $this->summary(self::ICELAND));
	}

	// spec: IMMICH-005.2
	public function testTheSummaryCountsOnlyTheAssetsHoneycombLists(): void {
		$this->library->add(self::id(6), self::NOW - 60, 0, ['albums' => [self::ICELAND], 'trashedAt' => '2026-11-19T08:00:00.000Z']);

		$this->assertSame(3, $this->summary(self::ICELAND)['assetCount']);
	}

	// spec: IMMICH-005.10
	public function testTheSummaryOfAnEmptyAlbumIsZerosWithoutANewestDate(): void {
		$this->library->albums['a1b2c3d4-0000-4000-8000-000000000009'] = 'Winter 2025';

		$this->assertSame(['assetCount' => 0, 'picked' => 0, 'rejected' => 0, 'undecided' => 0, 'newestAt' => null], $this->summary('a1b2c3d4-0000-4000-8000-000000000009'));
	}

	// spec: IMMICH-005.9
	public function testAnAssetInTwoAlbumsCountsItsOneDecisionInBoth(): void {
		$this->library->albums['a1b2c3d4-0000-4000-8000-000000000002'] = 'Best of 2024';
		$assets = $this->library->assets;
		$assets[1]['albums'] = [self::ICELAND, 'a1b2c3d4-0000-4000-8000-000000000002'];
		$this->library->assets = array_values($assets);

		$this->assertSame(['assetCount' => 1, 'picked' => 0, 'rejected' => 1, 'undecided' => 0, 'newestAt' => self::NOW - self::HOUR], $this->summary('a1b2c3d4-0000-4000-8000-000000000002'));
		$this->assertSame(1, $this->summary(self::ICELAND)['rejected']);
	}

	// spec: IMMICH-005.42
	public function testTheSummaryOfAnAlbumImmichNoLongerHoldsIsUnknown(): void {
		unset($this->library->albums[self::ICELAND]);

		$this->assertFailsWith(ImmichError::UnknownAlbum, fn () => $this->summary(self::ICELAND));
	}

	public function testTheSummaryOfAMalformedAlbumIsABadRequestThatAsksNothing(): void {
		$this->assertFailsWith(ImmichError::Request, fn () => $this->summary(null));
		$this->assertSame([], $this->immichRequests);
	}

	public function testAMalformedAlbumIsABadRequestThatAsksNothing(): void {
		$this->assertFailsWith(ImmichError::Request, fn () => $this->counts([], [], 'iceland'));
		$this->assertSame([], $this->immichRequests);
	}

	/**
	 * @param array<string, mixed> $filters
	 * @param list<mixed> $periods
	 * @return array{total: int, matching: int, flags: array<string, int>, ...<string, mixed>}
	 */
	private function counts(array $filters, array $periods, mixed $albumId): array {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(self::NOW);
		$counts = (new ImmichCounts($this->client(), new ImmichSearchFilter(), $this->decisions, $time, $this->classifiedKinds(), new FakeCacheFactory()))->of($this->connection(), $filters, $periods, $albumId);
		/** @var array{total: int, matching: int, flags: array<string, int>, ...<string, mixed>} */
		return json_decode(json_encode($counts, JSON_THROW_ON_ERROR), true, 512, JSON_THROW_ON_ERROR);
	}

	/** @return array{assetCount: int, picked: int, rejected: int, undecided: int, newestAt: ?int} */
	private function summary(mixed $albumId): array {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(self::NOW);
		return (new ImmichCounts($this->client(), new ImmichSearchFilter(), $this->decisions, $time, $this->classifiedKinds(), new FakeCacheFactory()))->summary($this->connection(), $albumId);
	}

	/** @return array<string, mixed> */
	private function statisticsFilter(): array {
		$body = $this->lastImmichBody('POST /search/statistics');
		$this->assertIsArray($body);
		$this->assertIsArray($body['filter']);
		/** @var array<string, mixed> */
		return $body['filter'];
	}

	private function decide(int $n, Flag $flag, int $rating, ?ColourLabel $label, AssetKind $kind, int $takenAt, ?string $model = 'Pixel 9 Pro'): void {
		$this->decisions->decide('alice', 'alice-phone', new AssetDecision(self::id($n), $rating, $label, $flag, false, $takenAt, $model, $kind, '2026-11-19T08:00:00.000Z'));
	}

	private function client(): ImmichClient {
		$files = new FakeLocalFiles();
		$files->files['/keys/alice-phone.key'] = 'key';
		return new ImmichClient($this->immichClients(), $files, new FakeLogger(), new FakeClock());
	}

	private function connection(): Connection {
		return new Connection('alice-phone', 'alice', 'Phone', 'http://immich-server:2283', '/keys/alice-phone.key', false);
	}

	private static function id(int $n): string {
		return sprintf('00000000-0000-4000-8000-%012d', $n);
	}
}
