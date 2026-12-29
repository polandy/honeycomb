<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Immich\ClassificationStates;
use OCA\Honeycomb\Immich\ClassificationStore;
use OCA\Honeycomb\Immich\Connection;
use OCA\Honeycomb\Immich\ImmichClient;
use OCA\Honeycomb\Immich\ImmichError;
use OCA\Honeycomb\Immich\ImmichSearchFilter;
use OCA\Honeycomb\Immich\KindClassification;
use OCA\Honeycomb\Immich\KindClassifier;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeUserConfigValues;
use OCP\AppFramework\Utility\ITimeFactory;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** The passes of the classification over a fake Immich: what they store, where they go on and how much one run reads (IMMICH-006). */
final class KindClassificationTest extends TestCase {
	use AssertsImmichFailure;
	use FakeImmichServer;
	use FakeUserConfigValues;

	private const int START = 1_796_000_000;
	private const int HOUR = 3_600;
	private const int DAY = 86_400;
	private const string SEARCH = 'POST /search/metadata';
	private const string STATISTICS = 'POST /search/statistics';
	private const int LIBRARY = 100_000;
	/** What one run may add to the memory it starts with; the pages of the whole library together take several times as much. */
	private const int MEMORY_LIMIT = 32 * 1024 * 1024;

	private FakeImmichLibrary $library;
	private FakeClassificationStore $store;
	private int $now = self::START;
	/** @var int the seconds each search takes */
	private int $searchSeconds = 0;

	#[\Override]
	protected function setUp(): void {
		$this->library = new FakeImmichLibrary();
		$this->store = new FakeClassificationStore();
		$this->immichUp();
	}

	// spec: IMMICH-006.5
	public function testTheFirstPassStoresTheKindAndRuleOfEveryUpload(): void {
		$this->add('a', 'Screenshot_1.png');
		$this->add('b', 'IMG-20260101-WA0001.jpg');
		$this->add('c', 'IMG_0001.jpg');
		$this->add('d', 'Screenshot_1.mp4', ['type' => 'VIDEO']);
		$this->add('e', 'signal-1.jpg', ['livePhotoVideoId' => 'motion']);
		$this->add('f', 'Screenshot_2.png', ['trashedAt' => '2026-01-01T00:00:00.000Z']);

		$this->assertFalse($this->classification()->run($this->connection()));

		$this->assertSame(['a' => 'screenshot by screenshot-name', 'b' => 'messenger by whatsapp-name', 'c' => 'photo', 'd' => 'video', 'e' => 'live'], $this->store->kinds('alice-phone'));
	}

	public function testAnEmptyLibraryFinishesItsPass(): void {
		$this->assertFalse($this->classification()->run($this->connection()));

		$this->assertFalse($this->classification()->isDue($this->connection()));
	}

	// spec: IMMICH-006.15
	public function testAPassCutOffByAnUnreachableImmichGoesOnAtTheSamePage(): void {
		$this->fill(2_500);
		$calls = 0;
		$this->immichRoute(self::SEARCH, /** @return array{int, string, string} */ function (array $options) use (&$calls): array {
			return ++$calls === 2 ? throw new \RuntimeException('cURL error 28: Operation timed out') : $this->library->search($options);
		});

		$this->assertFailsWith(ImmichError::Unreachable, fn (): bool => $this->classification()->run($this->connection()));
		$this->assertCount(1_000, $this->store->rows);
		$this->assertTrue($this->classification()->isDue($this->connection()));

		$this->assertFalse($this->classification()->run($this->connection()));

		$this->assertCount(2_500, $this->store->rows);
		$this->assertSame(4, $calls, 'The first page is not read again.');
	}

	// spec: IMMICH-006.15
	public function testMoreUploadsOfOneSecondThanAPageAreReadOnImmichsCursorAndARefusedOneRestartsThatSecond(): void {
		$this->fill(1_500);
		foreach (range(1, 2_500) as $n) {
			$this->library->add(sprintf('burst-%05d', $n), 9_000);
		}
		$refused = false;
		$this->immichRoute(self::SEARCH, /** @return array{int, string, string} */ function (array $options) use (&$refused): array {
			if (!$refused && isset(self::body($options)['cursor'])) {
				$refused = true;
				return [400, '{"message":"Invalid cursor"}', 'application/json'];
			}
			return $this->library->search($options);
		});
		$this->assertFailsWith(ImmichError::Version, fn (): bool => $this->classification()->run($this->connection()));
		$before = count($this->searches());

		$this->assertFalse($this->classification()->run($this->connection()));

		$this->assertCount(4_000, $this->store->rows);
		$resumed = $this->searches()[$before];
		$this->assertArrayNotHasKey('cursor', $resumed);
		$this->assertSame(['gte' => '1970-01-01T02:30:00Z'], $resumed['filter']['takenAt'] ?? null);
	}

	/** @return array<string, array{int, ImmichError}> */
	public static function failures(): array {
		return ['a refused key' => [401, ImmichError::Refused], 'a missing scope' => [403, ImmichError::Scope], 'a busy Immich' => [429, ImmichError::Busy]];
	}

	// spec: IMMICH-006.15
	#[DataProvider('failures')]
	public function testAnyOtherFailureKeepsThePlaceToo(int $status, ImmichError $error): void {
		$this->fill(1_500);
		$calls = 0;
		$this->immichRoute(self::SEARCH, /** @return array{int, string, string} */ function (array $options) use (&$calls, $status): array {
			return ++$calls === 1 ? $this->library->search($options) : [$status, '{"message":"no"}', 'application/json'];
		});
		$this->assertFailsWith($error, fn (): bool => $this->classification()->run($this->connection()));
		$this->immichUp();
		$before = count($this->searches());

		$this->assertFalse($this->classification()->run($this->connection()));

		$this->assertCount(1_500, $this->store->rows);
		$this->assertCount($before + 1, $this->searches(), 'Only the page that failed is read.');
	}

	// spec: IMMICH-006.17
	public function testAssetsLeavingImmichDuringAFullPassCostNoOtherAssetItsPlace(): void {
		$this->fill(2_500);
		$calls = 0;
		$this->immichRoute(self::SEARCH, /** @return array{int, string, string} */ function (array $options) use (&$calls): array {
			if (++$calls === 2) {
				array_splice($this->library->assets, 0, 30);
			}
			return $this->library->search($options);
		});

		$this->assertFalse($this->classification()->run($this->connection()));

		$left = array_map(static fn (array $asset): string => (string)$asset['id'], $this->library->assets);
		$this->assertSame([], array_values(array_diff($left, array_map(strval(...), array_keys($this->store->kinds('alice-phone'))))));
	}

	public function testAPageThatMeetsADecisionSavedMeanwhileIsStoredAgain(): void {
		$this->add('a', 'IMG_0001.jpg');
		$this->store->failures = 1;

		$this->assertFalse($this->classification()->run($this->connection()));

		$this->assertSame(['a' => 'photo'], $this->store->kinds('alice-phone'));
	}

	// spec: IMMICH-006.16
	public function testALibraryOf100000AssetsTakesSixBoundedRuns(): void {
		$pages = 0;
		$this->immichRoute(self::SEARCH, /** @return array{int, string, string} */ function (array $options) use (&$pages): array {
			$body = self::body($options);
			$this->assertSame([KindClassification::PAGE, 'asc'], [$body['size'], $body['orderBy']['direction'] ?? null]);
			$pages++;
			return self::page((int)strtotime($body['filter']['takenAt']['gte'] ?? '1970-01-01T00:00:00Z'));
		});
		$this->immichAnswers(self::STATISTICS, 200, ['total' => self::LIBRARY]);
		$store = new CountingClassificationStore();
		$perRun = [];
		do {
			$before = $pages;
			memory_reset_peak_usage();
			$memory = memory_get_usage();
			$more = $this->classification($store)->run($this->connection());
			$this->assertLessThan(self::MEMORY_LIMIT, memory_get_peak_usage() - $memory);
			$perRun[] = $pages - $before;
		} while ($more && count($perRun) < 10);

		$this->assertSame([20, 20, 20, 20, 20, 1], $perRun);
		$this->assertSame(self::LIBRARY, $store->assets);
		$this->assertSame(KindClassification::PAGE, $store->largestBlock);
	}

	// spec: IMMICH-006.16
	public function testASlowImmichEndsTheRunBeforeItsPagesAreUsedUp(): void {
		$this->fill(5_000);
		$this->searchSeconds = 70;

		$this->assertTrue($this->classification()->run($this->connection()));

		$this->assertCount(1_999, $this->store->rows, 'The second page starts at the last asset of the first.');
	}

	public function testALaterPassAsksOnlyForWhatChangedAndFindsARename(): void {
		$this->add('a', 'IMG_0001.jpg');
		$this->add('b', 'IMG_0002.jpg');
		$this->classification()->run($this->connection());
		$this->now += self::HOUR;
		$this->library->assets[0]['originalFileName'] = 'Screenshot 1.png';
		$this->library->assets[0]['updatedAt'] = gmdate('Y-m-d\TH:i:s.000\Z', $this->now - 60);

		$this->assertFalse($this->classification()->run($this->connection()));

		$this->assertSame(['gte' => gmdate('Y-m-d\TH:i:s\Z', self::START - 300)], $this->searches()[1]['filter']['updatedAt'] ?? null);
		$this->assertSame(['a' => 'screenshot by screenshot-name', 'b' => 'photo'], $this->store->kinds('alice-phone'));
		$this->assertSame(self::START, $this->store->rows['alice-phone/b']['pass'], 'An unchanged asset is not read again.');
	}

	// spec: IMMICH-006.17
	public function testAnAssetGoneFromImmichIsForgottenByAFullPassOnceADay(): void {
		$this->add('a', 'Screenshot_1.png');
		$this->add('b', 'IMG_0002.jpg');
		$this->classification()->run($this->connection());
		array_shift($this->library->assets);

		$this->now += self::HOUR;
		$this->classification()->run($this->connection());
		$this->now += self::HOUR;
		$this->classification()->run($this->connection());
		$this->assertSame(['a', 'b'], array_keys($this->store->kinds('alice-phone')), 'The library is read again once a day only.');

		$this->now = self::START + self::DAY;
		$this->classification()->run($this->connection());
		$this->now += self::HOUR;
		$this->classification()->run($this->connection());

		$this->assertSame(['b' => 'photo'], $this->store->kinds('alice-phone'));
		$full = array_values(array_filter($this->searches(), static fn (array $body): bool => !isset($body['filter']['updatedAt'])));
		$this->assertCount(2, $full);
	}

	public function testWithoutImmichsCountTheLibraryIsReadWholeOnceADay(): void {
		$this->add('a', 'IMG_0001.jpg');
		$this->immichAnswers(self::STATISTICS, 403, ['message' => 'Missing required permission: asset.statistics']);
		foreach ([0, self::HOUR, self::DAY, self::DAY + self::HOUR, self::DAY + 2 * self::HOUR] as $later) {
			$this->now = self::START + $later;
			$this->assertFalse($this->classification()->run($this->connection()));
		}

		$this->assertSame([true, false, false, true, false], array_map(static fn (array $body): bool => !isset($body['filter']['updatedAt']), $this->searches()));
	}

	public function testASecondRunLeavesTheConnectionToTheOneAtWork(): void {
		$this->fill(1_500);
		$meanwhile = [];
		$searches = 0;
		$this->immichRoute(self::SEARCH, /** @return array{int, string, string} */ function (array $options) use (&$meanwhile, &$searches): array {
			$this->assertLessThan(3, ++$searches, 'A second run reads pages too.');
			$meanwhile[] = [$this->classification()->isDue($this->connection()), $this->classification()->run($this->connection()), $this->classification()->isDue($this->connection('alice-camera'))];
			return $this->library->search($options);
		});

		$this->assertFalse($this->classification()->run($this->connection()));

		$this->assertSame([[false, false, true], [false, false, true]], $meanwhile);
		$this->assertCount(2, $this->searches(), 'Only the run at work reads pages.');
	}

	public function testAKilledRunLetsTheConnectionGoAfterAWhile(): void {
		$this->add('a', 'IMG_0001.jpg');
		(new ClassificationStates($this->userConfig()))->lease($this->connection(), $this->now + 900);
		$this->assertFalse($this->classification()->isDue($this->connection()));

		$this->now += 900;

		$this->assertTrue($this->classification()->isDue($this->connection()));
		$this->classification()->run($this->connection());
		$this->assertSame(['a' => 'photo'], $this->store->kinds('alice-phone'));
	}

	public function testAnOpenFirstPassStartsOverWhenItsAssetsLeftTheTable(): void {
		$this->fill(1_500);
		$this->searchSeconds = 130;
		$this->assertTrue($this->classification()->run($this->connection()));
		$this->store->rows = [];
		$this->searchSeconds = 0;

		$this->assertFalse($this->classification()->run($this->connection()));

		$this->assertCount(1_500, $this->store->rows);
	}

	// spec: IMMICH-006.13
	public function testAConnectionHandedToAnotherUserFinishesThoughThePreviousOneDecidedItsFirstPages(): void {
		$this->fill(3_500);
		$this->classification()->run($this->connection());
		$this->store->decided = true;
		$this->searchSeconds = 70;
		$bobs = $this->connection(user: 'bob');

		$this->assertSame([true, false], [$this->classification()->run($bobs), $this->classification()->run($bobs)]);
	}

	// spec: IMMICH-006.13
	public function testAConnectionGivenBackClassifiesItsFirstUsersAssetsAgain(): void {
		$this->fill(3);
		$this->classification()->run($this->connection());
		$this->now += self::HOUR;
		$this->classification()->run($this->connection(user: 'bob'));
		$this->assertSame([0, 3], [$this->store->count('alice', 'alice-phone'), $this->store->count('bob', 'alice-phone')]);

		$this->now += self::HOUR;
		$this->classification()->run($this->connection());

		$this->assertSame(3, $this->store->count('alice', 'alice-phone'));
	}

	// spec: IMMICH-006.13
	public function testAConnectionGivenBackIsReadWholeThoughItsFirstUserKeptADecidedAsset(): void {
		$this->fill(3);
		$this->classification()->run($this->connection());
		$decided = (string)array_key_first($this->store->rows);
		$this->now += self::HOUR;
		$this->classification()->run($this->connection(user: 'bob'));
		$this->store->rows[$decided]['user'] = 'alice';
		$this->assertSame([1, 2], [$this->store->count('alice', 'alice-phone'), $this->store->count('bob', 'alice-phone')]);

		$this->now += self::HOUR;
		$this->classification()->run($this->connection());

		$this->assertSame(3, $this->store->count('alice', 'alice-phone'));
	}

	public function testAUserWhoseAssetsWereSweptStartsOverThoughAnotherUsersStay(): void {
		$this->fill(3);
		$this->classification()->run($this->connection());
		$this->store->rows = array_map(static fn (array $row): array => ['user' => 'bob'] + $row, $this->store->rows);

		$this->now += self::HOUR;
		$this->classification()->run($this->connection());

		$this->assertSame(3, $this->store->count('alice', 'alice-phone'));
	}

	public function testAnUnchangedLibraryIsNeverReadWholeAgain(): void {
		$this->add('a', 'IMG_0001.jpg');
		$this->classification()->run($this->connection());
		foreach ([1, 2, 3] as $day) {
			$this->now = self::START + $day * self::DAY;
			$this->classification()->run($this->connection());
		}

		$this->assertCount(1, array_filter($this->searches(), static fn (array $body): bool => !isset($body['filter']['updatedAt'])));
	}

	// spec: IMMICH-006.18
	public function testAPassIsDueOnceTheConnectionsIntervalIsOver(): void {
		$this->classification()->run($this->connection(hours: 6));

		$this->now = self::START + 5 * self::HOUR;
		$this->assertFalse($this->classification()->isDue($this->connection(hours: 6)));
		$this->assertTrue($this->classification()->isDue($this->connection(hours: 1)));
		$this->now = self::START + 6 * self::HOUR - 60;
		$this->assertTrue($this->classification()->isDue($this->connection(hours: 6)));
	}

	// spec: IMMICH-006.19
	public function testThePassesOnlyReadImmich(): void {
		$this->add('a', 'Screenshot_1.png');
		$this->classification()->run($this->connection());
		$this->now += self::DAY;
		$this->classification()->run($this->connection());

		$this->assertSame([self::SEARCH, self::STATISTICS], array_values(array_unique(array_map(fn (array $request): string => $request['method'] . ' ' . $this->immichPath($request['url']), $this->immichRequests))));
	}

	public function testAStateWhoseAssetsLeftTheTableStartsOver(): void {
		$this->add('a', 'IMG_0001.jpg');
		$this->classification()->run($this->connection());
		$this->store->rows = [];

		$this->assertTrue($this->classification()->isDue($this->connection()));
		$this->classification()->run($this->connection());

		$this->assertSame(['a' => 'photo'], $this->store->kinds('alice-phone'));
	}

	public function testConnectionsKeepTheirOwnPlace(): void {
		$this->add('a', 'IMG_0001.jpg');
		$this->classification()->run($this->connection());

		$this->assertTrue($this->classification()->isDue($this->connection('alice-camera')));
		$this->assertFalse($this->classification()->isDue($this->connection()));
	}

	private function immichUp(): void {
		$this->immichRoute(self::SEARCH, function (array $options): array {
			$this->now += $this->searchSeconds;
			return $this->library->search($options);
		});
		$this->immichRoute(self::STATISTICS, fn (array $options): array => $this->library->statistics($options));
	}

	/** @param array<string, mixed> $override */
	private function add(string $id, string $name, array $override = []): void {
		$this->library->add($id, 1_000, override: ['originalFileName' => $name, 'exifInfo' => ['make' => null, 'model' => null], ...$override]);
	}

	private function fill(int $count): void {
		for ($n = 1; $n <= $count; $n++) {
			$this->library->add(sprintf('%05d', $n), $n);
		}
	}

	/**
	 * The search page from the capture time on of a library of `LIBRARY` assets, one a second, built only when asked.
	 * @return array{int, string, string}
	 */
	private static function page(int $from): array {
		$page = new FakeImmichLibrary();
		for ($n = $from; $n < min(self::LIBRARY, $from + KindClassification::PAGE); $n++) {
			$page->add(sprintf('%06d', $n), $n);
		}
		[$status, $body, $type] = $page->search(['body' => json_encode(['size' => KindClassification::PAGE, 'orderBy' => ['direction' => 'asc']], JSON_THROW_ON_ERROR)]);
		return [$status, $from + KindClassification::PAGE < self::LIBRARY ? str_replace('"nextCursor":null', '"nextCursor":"more"', $body) : $body, $type];
	}

	/**
	 * @param array<string, mixed> $options
	 * @return array{size: int, cursor?: string, orderBy?: array{direction: string}, filter: array{updatedAt?: array<string, string>, takenAt?: array<string, string>}} the search body Immich was sent
	 */
	private static function body(array $options): array {
		/** @var array{size: int, cursor?: string, orderBy?: array{direction: string}, filter: array{updatedAt?: array<string, string>, takenAt?: array<string, string>}} $body */
		$body = json_decode((string)$options['body'], true, 512, JSON_THROW_ON_ERROR);
		return $body;
	}

	/** @return list<array{size: int, cursor?: string, orderBy?: array{direction: string}, filter: array{updatedAt?: array<string, string>, takenAt?: array<string, string>}}> the bodies of the searches, in order */
	private function searches(): array {
		$searches = array_filter($this->immichRequests, static fn (array $request): bool => str_ends_with($request['url'], '/search/metadata'));
		return array_values(array_map(static fn (array $request): array => self::body($request['options']), $searches));
	}

	private function classification(?ClassificationStore $store = null): KindClassification {
		$files = new FakeLocalFiles();
		$files->files['/keys/alice-phone.key'] = 'key';
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->now);
		return new KindClassification(new ImmichClient($this->immichClients(), $files, new FakeLogger(), new FakeClock()), new ImmichSearchFilter(), new KindClassifier(), $store ?? $this->store, new ClassificationStates($this->userConfig()), $time);
	}

	private function connection(string $id = 'alice-phone', int $hours = 1, string $user = 'alice'): Connection {
		return new Connection($id, $user, 'Phone', 'http://immich-server:2283', '/keys/alice-phone.key', false, $hours);
	}
}
