<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Immich;

use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Immich\AssetDecision;
use OCA\Honeycomb\Immich\AssetKind;
use OCA\Honeycomb\Immich\ImmichError;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class ImmichAlbumListingTest extends TestCase {
	use AssertsImmichFailure;
	use FakeImmichServer;
	use ListsImmichPages;

	private const string ICELAND = 'a1b2c3d4-0000-4000-8000-000000000001';
	private const string BEST_OF = 'a1b2c3d4-0000-4000-8000-000000000002';

	private FakeImmichLibrary $library;

	#[\Override]
	protected function setUp(): void {
		$this->library = new FakeImmichLibrary();
		$this->library->albums = [self::ICELAND => 'Iceland', self::BEST_OF => 'Best of 2024'];
		$this->decisions = new FakeImmichDecisionStore();
		$this->immichRoute('POST /search/metadata', fn (array $options): array => $this->library->search($options));
		$this->immichRoute('GET /albums', fn (array $options): array => $this->library->album($options));
	}

	// spec: IMMICH-005.22
	public function testTheCursorsWalkEveryAssetOfTheAlbumOnceAndNoOther(): void {
		foreach (range(1, 300) as $n) {
			$this->library->add(self::id($n), self::NOW - 3600 * $n, 0, ['albums' => $n % 6 === 0 ? [] : [self::ICELAND]]);
		}

		$pages = $this->walkAlbum(self::ICELAND, 100);

		$this->assertSame([100, 100, 50], array_map('count', $pages));
		$this->assertSame(array_map(self::id(...), array_values(array_filter(range(1, 300), static fn (int $n): bool => $n % 6 !== 0))), array_merge(...$pages));
	}

	public function testTheSearchAsksForTheAlbumBesideTheUploadFilter(): void {
		$this->listing()->page($this->connection(), ['kinds' => ['photo']], null, 40, null, self::ICELAND);

		$filter = $this->searchFilter();
		$this->assertSame(['any' => [self::ICELAND]], $filter['albumIds']);
		$this->assertSame(['eq' => null], $filter['libraryId']);
		$this->assertSame([['type' => ['eq' => 'IMAGE'], 'isMotion' => ['eq' => false]]], $filter['or']);
	}

	// spec: IMMICH-005.22
	public function testTheLibraryListingAsksForNoAlbum(): void {
		$this->library->add(self::id(1), self::NOW - 60, 0, ['albums' => [self::ICELAND]]);
		$this->library->add(self::id(2), self::NOW - 120);

		$page = $this->listing()->page($this->connection(), [], null, 100);

		$this->assertSame([self::id(1), self::id(2)], array_column($page['entries'], 'assetId'));
		$this->assertArrayNotHasKey('albumIds', $this->searchFilter());
		$this->assertSame(['POST /search/metadata'], $this->askedRoutes());
	}

	// spec: IMMICH-005.22
	public function testACursorOfOneAlbumOrOfTheLibraryIsABadRequestInAnother(): void {
		foreach (range(1, 3) as $n) {
			$this->library->add(self::id($n), self::NOW - 60 * $n, 0, ['albums' => [self::ICELAND, self::BEST_OF]]);
		}
		$library = $this->listing()->page($this->connection(), [], null, 1)['nextCursor'];
		$iceland = $this->listing()->page($this->connection(), [], null, 1, null, self::ICELAND)['nextCursor'];
		$this->assertIsString($library);
		$this->assertIsString($iceland);
		$this->immichRequests = [];

		$this->assertFailsWith(ImmichError::Request, fn () => $this->listing()->page($this->connection(), [], $iceland, 1, null, self::BEST_OF));
		$this->assertFailsWith(ImmichError::Request, fn () => $this->listing()->page($this->connection(), [], $library, 1, null, self::ICELAND));
		$this->assertFailsWith(ImmichError::Request, fn () => $this->listing()->page($this->connection(), [], $iceland, 1));
		$this->assertSame([], $this->immichRequests);
	}

	/** @return array<string, array{mixed}> */
	public static function malformedAlbums(): array {
		return ['an empty id' => [''], 'no UUID' => ['iceland'], 'an upper-case UUID' => [strtoupper(self::ICELAND)], 'a number' => [7], 'a list' => [[self::ICELAND]]];
	}

	#[DataProvider('malformedAlbums')]
	public function testAMalformedAlbumIsABadRequestThatAsksNothingOfImmich(mixed $albumId): void {
		$this->assertFailsWith(ImmichError::Request, fn () => $this->listing()->page($this->connection(), [], null, 100, null, $albumId));
		$this->assertSame([], $this->immichRequests);
	}

	// spec: IMMICH-005.42
	public function testAnAlbumImmichNoLongerHoldsIsUnknownAndNoPageIsAsked(): void {
		$this->library->add(self::id(1), self::NOW - 60, 0, ['albums' => [self::ICELAND]]);
		$this->library->add(self::id(2), self::NOW - 120, 0, ['albums' => [self::ICELAND]]);
		$cursor = $this->listing()->page($this->connection(), [], null, 1, null, self::ICELAND)['nextCursor'];
		$this->assertIsString($cursor);
		unset($this->library->albums[self::ICELAND]);
		$this->immichRequests = [];

		$this->assertFailsWith(ImmichError::UnknownAlbum, fn () => $this->listing()->page($this->connection(), [], $cursor, 1, null, self::ICELAND));
		$this->assertSame(['GET /albums'], $this->askedRoutes());
		$this->assertSame([['id' => self::ICELAND]], array_map(static fn (array $request): mixed => $request['options']['query'] ?? null, $this->immichRequests));
	}

	// spec: IMMICH-005.43
	public function testAnUnreachableImmichIsUnreachableInAnAlbum(): void {
		$this->immichDown('GET /albums');

		$this->assertFailsWith(ImmichError::Unreachable, fn () => $this->listing()->page($this->connection(), [], null, 100, null, self::ICELAND));
	}

	// spec: IMMICH-005.32
	public function testAKeyWithoutTheAlbumScopeNamesIt(): void {
		$this->immichAnswers('GET /albums', 403, ['message' => 'Missing required permission: album.read']);

		$failure = $this->assertFailsWith(ImmichError::Scope, fn () => $this->listing()->page($this->connection(), [], null, 100, null, self::ICELAND));

		$this->assertSame('album.read', $failure->scope);
	}

	// spec: IMMICH-005.9
	public function testAnAssetInTwoAlbumsShowsItsOneDecisionInBoth(): void {
		$this->library->add(self::id(1), self::NOW - 60, 0, ['albums' => [self::ICELAND, self::BEST_OF]]);
		$this->decide(1, Flag::Rejected);

		foreach ([self::ICELAND, self::BEST_OF] as $album) {
			$entries = $this->listing()->page($this->connection(), [], null, 100, null, $album)['entries'];
			$this->assertSame([[self::id(1), 'rejected']], array_map(static fn (array $entry): array => [$entry['assetId'], $entry['flag']], $entries));
		}
	}

	// spec: IMMICH-005.27
	public function testADecisionFilterInAnAlbumListsTheAlbumsDecidedAssetsOnly(): void {
		foreach (range(1, 4) as $n) {
			$this->library->add(self::id($n), self::NOW - 60 * $n, 0, ['albums' => $n <= 2 ? [self::ICELAND] : []]);
			$this->decide($n, Flag::Picked);
		}

		$page = $this->listing()->page($this->connection(), ['flags' => ['picked']], null, 100, null, self::ICELAND);

		$this->assertSame([self::id(1), self::id(2)], array_column($page['entries'], 'assetId'));
		$this->assertSame([], $this->decisions->hidden, 'an asset outside the album is not hidden in Immich');
	}

	public function testADecisionFilterPageOfAssetsOutsideTheAlbumIsEmptyButGoesOn(): void {
		foreach (range(1, 3) as $n) {
			$this->library->add(self::id($n), self::NOW - 60 * $n, 0, ['albums' => $n === 3 ? [self::ICELAND] : []]);
			$this->decide($n, Flag::Picked);
		}

		$first = $this->listing()->page($this->connection(), ['flags' => ['picked']], null, 2, null, self::ICELAND);
		$this->assertIsString($first['nextCursor']);
		$second = $this->listing()->page($this->connection(), ['flags' => ['picked']], $first['nextCursor'], 2, null, self::ICELAND);

		$this->assertSame([], $first['entries']);
		$this->assertSame([self::id(3)], array_column($second['entries'], 'assetId'));
		$this->assertNull($second['nextCursor']);
	}

	/** @return list<list<string>> */
	private function walkAlbum(string $albumId, int $size): array {
		$pages = [];
		$cursor = null;
		do {
			$page = $this->listing()->page($this->connection(), [], $cursor, $size, null, $albumId);
			$pages[] = array_column($page['entries'], 'assetId');
			$cursor = $page['nextCursor'];
		} while ($cursor !== null && count($pages) < 10);
		return $pages;
	}

	/** @return array<string, mixed> */
	private function searchFilter(): array {
		$body = $this->lastImmichBody('POST /search/metadata');
		$this->assertIsArray($body);
		$this->assertIsArray($body['filter']);
		/** @var array<string, mixed> */
		return $body['filter'];
	}

	/** @return list<string> */
	private function askedRoutes(): array {
		return array_map(fn (array $request): string => $request['method'] . ' ' . $this->immichPath($request['url']), $this->immichRequests);
	}

	private function decide(int $n, Flag $flag): void {
		$this->decisions->decide('alice', 'alice-phone', new AssetDecision(self::id($n), 0, null, $flag, false, self::NOW - 60 * $n, 'Pixel 9 Pro', AssetKind::Photo, '2026-11-19T08:00:00.000Z'));
	}
}
