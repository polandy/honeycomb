<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Immich\AssetDecision;
use OCA\Honeycomb\Immich\AssetFacets;
use OCA\Honeycomb\Immich\AssetKind;
use OCA\Honeycomb\Immich\ClassifiedAsset;
use OCA\Honeycomb\Immich\Connection;
use OCA\Honeycomb\Immich\ImmichClient;
use OCA\Honeycomb\Immich\ImmichCounts;
use OCA\Honeycomb\Immich\ImmichError;
use OCA\Honeycomb\Immich\ImmichSearchFilter;
use OCA\Honeycomb\Immich\KindClassifier;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCP\AppFramework\Utility\ITimeFactory;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** The kinds *Screenshots* and *Messenger images* in the listing and the counts, over a fake Immich that knows neither (IMMICH-006). */
final class ImmichKindsTest extends TestCase {
	use AssertsImmichFailure;
	use FakeImmichServer;
	use ListsImmichPages;

	private const int HOUR = 3_600;
	private const string ICELAND = 'a1b2c3d4-0000-4000-8000-000000000001';
	/** By number, newest first: 1 to 10 photos, 11 to 13 screenshots, 14 and 15 messenger images, 16 a live photo, 17 a video. */
	private const array SCREENSHOTS = [11, 12, 13];
	private const array MESSENGER = [14, 15];

	private FakeImmichLibrary $library;

	#[\Override]
	protected function setUp(): void {
		$this->library = new FakeImmichLibrary();
		$this->library->albums = [self::ICELAND => 'Iceland'];
		$this->decisions = new FakeImmichDecisionStore();
		$this->kindStore()->decisions = $this->decisions;
		$this->immichRoute('POST /search/metadata', fn (array $options): array => $this->library->search($options));
		$this->immichRoute('POST /search/statistics', fn (array $options): array => $this->library->statistics($options));
		$this->immichRoute('GET /albums', fn (array $options): array => $this->library->album($options));
		$this->immichAnswers('GET /search/suggestions', 200, ['Pixel 9 Pro']);
		foreach (range(1, 17) as $n) {
			$this->library->add(self::id($n), self::takenAt($n), 0, match (true) {
				in_array($n, self::SCREENSHOTS, true) => ['originalFileName' => "Screenshot_$n.png", 'exifInfo' => null],
				in_array($n, self::MESSENGER, true) => ['originalFileName' => "IMG-20260101-WA00$n.jpg", 'exifInfo' => null],
				$n === 16 => ['originalFileName' => 'Screenshot_16.jpg', 'livePhotoVideoId' => 'motion-part'],
				$n === 17 => ['originalFileName' => 'signal-17.mp4', 'type' => 'VIDEO', 'duration' => 3000],
				default => [],
			});
		}
	}

	// spec: IMMICH-006.6
	public function testTheCountsOfTheKindsAddUpToTheTotal(): void {
		$this->classifyLibrary();

		$counts = $this->counts([]);

		$this->assertSame([17, ['photo' => 10, 'live' => 1, 'video' => 1, 'screenshot' => 3, 'messenger' => 2]], [$counts['total'], $counts['kinds']]);
	}

	/** @return array<string, array{list<string>, list<int>}> */
	public static function chosenKinds(): array {
		return [
			'no kind' => [[], range(1, 17)],
			'photos' => [['photo'], range(1, 10)],
			'screenshots' => [['screenshot'], self::SCREENSHOTS],
			'both classified kinds in one order' => [['messenger', 'screenshot'], [...self::SCREENSHOTS, ...self::MESSENGER]],
			'photos and screenshots' => [['photo', 'screenshot'], [...range(1, 10), ...self::SCREENSHOTS]],
			'screenshots and videos' => [['screenshot', 'video'], [...self::SCREENSHOTS, 17]],
			'live photos and videos' => [['live', 'video'], [16, 17]],
			'every kind' => [['photo', 'live', 'video', 'screenshot', 'messenger'], range(1, 17)],
		];
	}

	// spec: IMMICH-006.7
	/**
	 * @param list<string> $kinds
	 * @param list<int> $expected
	 */
	#[DataProvider('chosenKinds')]
	public function testTheListingAndTheTotalHoldTheChosenKinds(array $kinds, array $expected): void {
		$this->classifyLibrary();

		$pages = $this->walk(['kinds' => $kinds], 2);

		$this->assertSame(array_map(self::id(...), $expected), array_merge(...$pages));
		$this->assertLessThanOrEqual(2, max(array_map(count(...), $pages)));
		$counts = $this->counts(['kinds' => $kinds]);
		$this->assertSame([count($expected), count($expected)], [$counts['total'], $counts['matching']]);
	}

	public function testTheOtherFiltersNarrowAClassifiedKind(): void {
		$this->classifyLibrary();
		$this->decide(12, Flag::Rejected);
		$this->decide(1, Flag::Picked);

		$this->assertSame([[self::id(11), self::id(13)]], $this->walk(['kinds' => ['screenshot'], 'flags' => ['unflagged', 'picked']], 5));
		$this->assertSame([[self::id(12)]], $this->walk(['kinds' => ['screenshot'], 'flags' => ['rejected']], 5));
		$this->assertSame([[self::id(12), self::id(13)]], $this->walk(['kinds' => ['screenshot'], 'takenBefore' => self::takenAt(11)], 5));
		$this->assertSame([[]], $this->walk(['kinds' => ['screenshot'], 'devices' => ['Pixel 9 Pro']], 5));
		$counts = $this->counts(['kinds' => ['screenshot']], [['takenAfter' => null, 'takenBefore' => self::takenAt(11)]]);
		$this->assertSame([3, ['picked' => 0, 'rejected' => 1, 'unflagged' => 2], [2]], [$counts['total'], $counts['flags'], $counts['periods']]);
		$this->assertSame([['model' => 'Pixel 9 Pro', 'count' => 0], ['model' => null, 'count' => 3]], [['model' => 'Pixel 9 Pro', 'count' => $this->counts(['kinds' => ['screenshot'], 'devices' => ['Pixel 9 Pro']])['total']], ...$counts['devices']]);
	}

	// spec: IMMICH-006.7
	public function testAMixedListingAndItsTotalHoldOnlyWhatAPassHasSeen(): void {
		$this->classifyLibrary();
		$this->library->add(self::id(18), self::takenAt(0), 0, ['originalFileName' => 'new.mp4', 'type' => 'VIDEO', 'duration' => 3000]);

		$this->assertSame([[self::id(18), self::id(17)]], $this->walk(['kinds' => ['video']], 5));
		foreach ([['screenshot', 'video'], ['screenshot', 'live']] as $kinds) {
			$listed = array_merge(...$this->walk(['kinds' => $kinds], 5));
			$counts = $this->counts(['kinds' => $kinds]);
			$this->assertSame([4, 4, 4], [count($listed), $counts['total'], $counts['matching']]);
		}
	}

	// spec: IMMICH-006.7
	public function testAPageEndingOnAFilmFromBefore1970IsFollowedByTheNext(): void {
		$this->library->assets = [];
		foreach ([1, 2, 3] as $n) {
			$this->library->add(self::id($n), -$n * self::HOUR, 0, ['originalFileName' => "Screenshot_$n.png"]);
		}
		$this->classifyLibrary();

		$this->assertSame([[self::id(1)], [self::id(2)], [self::id(3)]], $this->walk(['kinds' => ['screenshot']], 1));
	}

	// spec: IMMICH-006.6
	public function testTheClassifiedKindsAreCountedWithoutACallToImmich(): void {
		$this->classifyLibrary();
		$this->counts([]);

		$filters = array_map(static fn (array $request): string => (string)($request['options']['body'] ?? ''), array_values(array_filter($this->immichRequests, static fn (array $request): bool => str_ends_with($request['url'], '/search/statistics'))));

		$this->assertCount(6, $filters, 'The total, one device, no camera data and the three kinds Immich tells.');
	}

	// spec: IMMICH-006.8
	public function testBeforeTheFirstPassHasFinishedTheKindsAreNotAvailableAndCountAsPhotos(): void {
		$this->kindStore()->record('alice', 'alice-phone', $this->libraryKinds(), 1);
		$this->decide(11, Flag::Picked, AssetKind::Screenshot);

		$counts = $this->counts([]);
		$photos = $this->counts(['kinds' => ['photo']]);

		$this->assertSame(['photo' => 15, 'live' => 1, 'video' => 1, 'screenshot' => null, 'messenger' => null], $counts['kinds']);
		$this->assertSame([15, 15, 1], [$photos['total'], $photos['matching'], $photos['flags']['picked']]);
		$this->assertSame(17, $this->counts(['kinds' => ['screenshot']])['total'], 'A kind not available is no filter.');
		$this->assertFailsWith(ImmichError::Request, fn () => $this->listing()->page($this->connection(), ['kinds' => ['photo', 'screenshot']], null, 5));
		$entries = $this->listing()->page($this->connection(), ['kinds' => ['photo']], null, 50)['entries'];
		$this->assertSame([15, ['photo'], [null]], [count($entries), array_values(array_unique(array_column($entries, 'kind'))), array_values(array_unique(array_column($entries, 'kindRule')))]);
	}

	// spec: IMMICH-006.8
	public function testAConnectionWhoseAssetsLeftTheTableIsNotAvailableAgain(): void {
		$this->classifyLibrary();
		$this->kindStore()->rows = [];

		$this->assertNull($this->counts([])['kinds']['screenshot']);
	}

	// spec: IMMICH-006.9
	public function testAFinishedPassThatFoundNoneCountsZero(): void {
		$this->library->assets = array_slice($this->library->assets, 0, 13);
		$this->classifyLibrary();
		$this->assertSame([3, 0], [$this->counts([])['kinds']['screenshot'], $this->counts([])['kinds']['messenger']]);

		$this->library->assets = [];
		$this->classifyLibrary();
		$this->assertSame(['photo' => 0, 'live' => 0, 'video' => 0, 'screenshot' => 0, 'messenger' => 0], $this->counts([])['kinds']);
	}

	// spec: IMMICH-006.1, IMMICH-006.4
	public function testAnEntryNamesItsKindAndTheMatchedRule(): void {
		$this->library->assets = [];
		$this->library->add(self::id(1), self::takenAt(1), 0, ['originalFileName' => 'Screenshot_20260101-101010.png']);
		$this->library->add(self::id(2), self::takenAt(2), 0, ['originalFileName' => 'Bildschirmfoto 2026-01-01.png', 'exifInfo' => null]);
		$this->library->add(self::id(3), self::takenAt(3), 0, ['originalFileName' => 'IMG_0001.jpg']);
		$this->library->add(self::id(4), self::takenAt(4), 0, ['originalFileName' => 'signal-2026-01-01.png', 'exifInfo' => null]);
		$this->classifyLibrary();

		$this->assertSame([['screenshot', 'screenshot-name'], ['screenshot', 'screenshot-name'], ['photo', null], ['screenshot', 'png-without-camera']], $this->kindsOf([]));
		$this->assertSame(['photo' => 1, 'live' => 0, 'video' => 0, 'screenshot' => 3, 'messenger' => 0], $this->counts([])['kinds']);
	}

	// spec: IMMICH-006.10
	public function testANewAssetIsClassifiedOnItsPageAndARenamedOneKeepsItsKindUntilTheNextPass(): void {
		$this->library->assets = array_slice($this->library->assets, 0, 1);
		$this->classifyLibrary();
		$this->decide(1, Flag::Picked);
		$this->library->assets = [];
		$this->library->add(self::id(1), self::takenAt(1), 0, ['originalFileName' => 'Screenshot 1.png']);
		$this->library->add(self::id(2), self::takenAt(2), 0, ['originalFileName' => 'IMG-20260101-WA0002.jpg', 'exifInfo' => null]);

		$this->assertSame([['photo', null], ['messenger', 'whatsapp-name']], $this->kindsOf([]));
		$this->assertSame([['photo', null], ['messenger', 'whatsapp-name']], $this->kindsOf(['kinds' => ['photo']]), 'The new one shows where it is counted.');
		$this->assertSame([2, 0], [$this->counts([])['kinds']['photo'], $this->counts([])['kinds']['messenger']]);

		$this->classifyLibrary();

		$this->assertSame([['screenshot', 'screenshot-name'], ['messenger', 'whatsapp-name']], $this->kindsOf([]));
		$this->assertSame([], $this->kindsOf(['kinds' => ['photo']]));
		$this->assertSame('picked', $this->listing()->page($this->connection(), ['kinds' => ['screenshot']], null, 5)['entries'][0]['flag']);
	}

	// spec: IMMICH-006.13
	public function testAnotherConnectionsAssetsAndDecisionsNeverCount(): void {
		$this->classifyLibrary();
		$bob = new Connection('bob-phone', 'bob', 'Phone', 'http://immich-server:2283', '/keys/alice-phone.key', false);
		$this->classified($bob, [self::classifiedAsset(self::id(40), self::takenAt(11), AssetKind::Screenshot, 'screenshot-name'), self::classifiedAsset(self::id(41), self::takenAt(12), AssetKind::Screenshot, 'screenshot-name')]);
		$this->decisions->decide('bob', 'bob-phone', $this->decision(40, Flag::Rejected, AssetKind::Screenshot));

		$alice = $this->counts(['kinds' => ['screenshot']]);
		$bobs = $this->counts(['kinds' => ['screenshot']], [], null, $bob);

		$this->assertSame([3, 0], [$alice['total'], $alice['flags']['rejected']]);
		$this->assertSame([2, 1], [$bobs['total'], $bobs['flags']['rejected']]);
	}

	// spec: IMMICH-006.7
	public function testAnAlbumCountsAndListsItsOwnClassifiedAssets(): void {
		foreach ([1, 11, 12, 14, 17] as $n) {
			$this->library->assets = array_map(static fn (array $asset): array => $asset['id'] === self::id($n) ? [...$asset, 'albums' => [self::ICELAND]] : $asset, $this->library->assets);
		}
		$this->classifyLibrary();
		$this->decide(1, Flag::Rejected);
		$this->decide(12, Flag::Picked);
		$this->decide(13, Flag::Picked);

		$counts = $this->counts([], [['takenAfter' => null, 'takenBefore' => self::takenAt(11)]], self::ICELAND);
		$screenshots = $this->counts(['kinds' => ['screenshot']], [['takenAfter' => null, 'takenBefore' => self::takenAt(11)]], self::ICELAND);

		$this->assertSame([5, ['photo' => 1, 'live' => 0, 'video' => 1, 'screenshot' => 2, 'messenger' => 1]], [$counts['total'], $counts['kinds']]);
		$this->assertSame([2, ['picked' => 1, 'rejected' => 0, 'unflagged' => 1], 2, [1]], [$screenshots['total'], $screenshots['flags'], $screenshots['matching'], $screenshots['periods']]);
		$this->assertSame(['picked' => 0, 'rejected' => 1, 'unflagged' => 0], $this->counts(['kinds' => ['photo']], [], self::ICELAND)['flags']);
		$this->assertSame([self::id(11), self::id(12)], array_column($this->listing()->page($this->connection(), ['kinds' => ['screenshot']], null, 5, null, self::ICELAND)['entries'], 'assetId'));
	}

	// spec: IMMICH-006.7
	public function testAClassifiedKindInAnAlbumAsksForNoneOfTheLibrarysOtherAssets(): void {
		$this->library->assets = array_map(static fn (array $asset): array => $asset['id'] === self::id(13) ? [...$asset, 'albums' => [self::ICELAND]] : $asset, $this->library->assets);
		$this->classifyLibrary();
		$this->immichRequests = [];

		$page = $this->listing()->page($this->connection(), ['kinds' => ['screenshot']], null, 1, null, self::ICELAND);

		$this->assertSame([[self::id(13)], null], [array_column($page['entries'], 'assetId'), $page['nextCursor']]);
		$this->assertCount(1, array_filter($this->immichRequests, static fn (array $request): bool => str_ends_with((string)$request['url'], '/search/metadata')));
	}

	// spec: IMMICH-006.21
	public function testAClassifiedKindHasNoPageAroundAnAsset(): void {
		$this->classifyLibrary();

		$this->assertFailsWith(ImmichError::Request, fn () => $this->listing()->page($this->connection(), ['kinds' => ['screenshot']], null, 5, ['assetId' => self::id(11), 'takenAt' => self::takenAt(11)]));
	}

	// spec: IMMICH-006.8
	public function testACursorFromBeforeTheFirstPassStillWorksOnceItHasFinished(): void {
		$first = $this->listing()->page($this->connection(), ['kinds' => ['photo']], null, 9);
		$this->classifyLibrary();

		$second = $this->listing()->page($this->connection(), ['kinds' => ['photo']], $first['nextCursor'], 9);

		$this->assertSame([self::id(10)], array_column($second['entries'], 'assetId'));
	}

	/** Runs the classifier over the library as a finished pass would leave it. */
	private function classifyLibrary(): void {
		$this->classified($this->connection(), $this->libraryKinds());
	}

	/** @return list<ClassifiedAsset> */
	private function libraryKinds(): array {
		return array_map(static function (array $asset): ClassifiedAsset {
			$facets = AssetFacets::of($asset);
			return ClassifiedAsset::of($facets, (new KindClassifier())->ruleFor($facets));
		}, $this->library->assets);
	}

	/**
	 * The asset ids of every page.
	 * @param array<string, mixed> $filters
	 * @return non-empty-list<list<string>>
	 */
	private function walk(array $filters, int $size): array {
		$pages = [];
		$cursor = null;
		do {
			$page = $this->listing()->page($this->connection(), $filters, $cursor, $size);
			$pages[] = array_column($page['entries'], 'assetId');
			$cursor = $page['nextCursor'];
		} while ($cursor !== null);
		return $pages;
	}

	/**
	 * The kind and rule of every entry.
	 * @param array<string, mixed> $filters
	 * @return list<array{string, ?string}>
	 */
	private function kindsOf(array $filters): array {
		return array_map(static fn (array $entry): array => [$entry['kind'], $entry['kindRule']], $this->listing()->page($this->connection(), $filters, null, 50)['entries']);
	}

	/**
	 * @param array<string, mixed> $filters
	 * @param list<mixed> $periods
	 * @return array{total: int, matching: int, flags: array<string, int>, devices: list<array{model: ?string, count: int}>, kinds: array<string, ?int>, periods: list<int>, ...<string, mixed>}
	 */
	private function counts(array $filters, array $periods = [], ?string $albumId = null, ?Connection $connection = null): array {
		$files = new FakeLocalFiles();
		$files->files['/keys/alice-phone.key'] = 'key';
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturn(self::NOW);
		$client = new ImmichClient($this->immichClients(), $files, new FakeLogger(), new FakeClock());
		return (new ImmichCounts($client, new ImmichSearchFilter(), $this->decisions, $time, $this->classifiedKinds(), new FakeCacheFactory()))->of($connection ?? $this->connection(), $filters, $periods, $albumId);
	}

	private function decide(int $n, Flag $flag, ?AssetKind $kind = null): void {
		$this->decisions->decide('alice', 'alice-phone', $this->decision($n, $flag, $kind ?? (in_array($n, self::SCREENSHOTS, true) ? AssetKind::Screenshot : AssetKind::Photo)));
	}

	private function decision(int $n, Flag $flag, AssetKind $kind): AssetDecision {
		return new AssetDecision(self::id($n), 0, null, $flag, false, self::takenAt($n), null, $kind, '2026-11-19T08:00:00.000Z');
	}

	/** The capture time of the n-th newest asset. */
	private static function takenAt(int $n): int {
		return self::NOW - $n * self::HOUR;
	}
}
