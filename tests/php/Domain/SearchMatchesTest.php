<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\Domain\SearchMatches;
use OCA\Honeycomb\Domain\SearchQuery;
use OCA\Honeycomb\Domain\SearchRow;
use PHPUnit\Framework\TestCase;

final class SearchMatchesTest extends TestCase {
	/**
	 * @param list<string> $names
	 * @return list<SearchRow>
	 */
	private static function rows(array $names): array {
		return array_map(static fn (string $name, int $key): SearchRow => new SearchRow(100 + $key, 7, $name, 10 + $key, 1_700_000_000, "etag-$key", 'image/jpeg'), $names, array_keys($names));
	}

	// spec: SEARCH-004.1
	public function testAPairIsOneMatchWithItsFilesAndSidecar(): void {
		$found = SearchMatches::of(self::rows(['IMG_0042.JPG', 'IMG_0001.JPG', 'IMG_0042.CR3.xmp', 'IMG_0042.CR3']), SearchQuery::fromRequest('0042'), PairingExtensions::defaults());

		$this->assertSame(2, $found['scanned']);
		$this->assertCount(1, $found['matches']);
		$this->assertSame('IMG_0042', $found['matches'][0]['name']);
		$this->assertSame([['IMG_0042.CR3', 'raw', 103], ['IMG_0042.JPG', 'rendered', 100], ['IMG_0042.CR3.xmp', 'sidecar', 102]], array_map(static fn (array $file): array => [$file['name'], $file['kind'], $file['fileId']], $found['matches'][0]['files']));
		$this->assertSame(['fileId' => 100, 'name' => 'IMG_0042.JPG', 'kind' => 'rendered', 'mime' => 'image/jpeg', 'size' => 10, 'mtime' => 1_700_000_000, 'etag' => 'etag-0'], $found['matches'][0]['files'][1]);
	}

	public function testNoRowsAreNoPhotos(): void {
		$this->assertSame(['matches' => [], 'scanned' => 0], SearchMatches::of([], SearchQuery::fromRequest('0042'), PairingExtensions::defaults()));
	}

	// spec: SEARCH-004.4
	public function testTheFilesOfTheLastPhotoWaitForTheNextPage(): void {
		$this->assertSame(2, SearchMatches::kept(self::rows(['IMG_0997.JPG', 'IMG_0998.JPG', 'IMG_0999.CR3', 'img_0999.xmp'])));
		$this->assertSame(1, SearchMatches::kept(self::rows(['IMG_0998.JPG', 'IMG_0999.CR3'])));
	}

	// spec: SEARCH-004.4
	public function testAPageOfOnePhotoKeepsAllItsFiles(): void {
		$this->assertSame(2, SearchMatches::kept(self::rows(['IMG_0999.CR3', 'IMG_0999.JPG'])));
		$this->assertSame(0, SearchMatches::kept([]));
	}
}
