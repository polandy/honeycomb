<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Listing;

use OCA\Honeycomb\Domain\PairingRules;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Listing\EntryFactory;
use OCA\Honeycomb\Service\Listing\ListingService;
use OCA\Honeycomb\Service\Listing\ListingTooLargeException;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeQualityStore;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCP\Files\File;
use OCP\Files\IRootFolder;
use OCP\FilesMetadata\IFilesMetadataManager;
use PHPUnit\Framework\TestCase;

final class ListingServiceLimitTest extends TestCase {
	use FakeFiles;

	private function service(IRootFolder $root, array $metadata, int $pictureLimit, int $listedLimit = PHP_INT_MAX): ListingService {
		$manager = $this->createStub(IFilesMetadataManager::class);
		$manager->method('getMetadataForFiles')->willReturnCallback(
			static fn (array $ids): array => array_intersect_key($metadata, array_flip($ids)),
		);
		return new ListingService(new UserFolderResolver($root), $this->listedFiles(), new EntryFactory($manager, new FakeVisualHashStore(), new FakeFlagStore(), new FakeQualityStore()), $this->noBackfill(), $pictureLimit, $listedLimit);
	}

	// spec: LISTING-001.6
	public function testAboveThePictureLimitKeepsTheEarliestPicturesWithAllTheirFilesAndTotalsAll(): void {
		$folder = $this->folder('/Photos');
		$folder->method('getDirectoryListing')->willReturn([
			$this->file(1, '/Photos/a_2024.jpg'),
			$this->file(2, '/Photos/b_2019.jpg'),
			$this->file(3, '/Photos/b_2019.nef'),
			$this->file(4, '/Photos/b_2019.nef.xmp'),
			$this->file(5, '/Photos/d_2021.jpg'),
		]);
		$metadata = [
			1 => $this->metadata(['photos-original_date_time' => 1_700_000_000]),
			2 => $this->metadata(['photos-original_date_time' => 1_550_000_000]),
			3 => $this->metadata(['photos-original_date_time' => 1_550_000_000]),
			5 => $this->metadata(['photos-original_date_time' => 1_620_000_000]),
		];

		$listing = $this->service($this->rootWith(['/Photos' => $folder]), $metadata, 2)->list($this->user(), 'Photos', false);

		$this->assertSame([2, 3, 4, 5], array_column($this->entriesOf($listing), 'fileId'));
		$this->assertTrue($listing->jsonSerialize()['truncated']);
		$this->assertSame(3, $listing->jsonSerialize()['total']);
	}

	// spec: LISTING-001.24
	public function testAPictureWithoutACaptureTimeSortsAfterTheCapturedOnesTiesByPath(): void {
		$folder = $this->folder('/Photos');
		$folder->method('getDirectoryListing')->willReturn([$this->file(3, '/Photos/c.jpg'), $this->file(1, '/Photos/a.jpg'), $this->file(2, '/Photos/b.jpg'), $this->file(4, '/Photos/d.jpg')]);
		$metadata = [4 => $this->metadata(['photos-original_date_time' => 1_800_000_000])];

		$listing = $this->service($this->rootWith(['/Photos' => $folder]), $metadata, 2)->list($this->user(), 'Photos', false);

		$this->assertSame([1, 4], array_column($this->entriesOf($listing), 'fileId'));
	}

	// spec: LISTING-001.6
	public function testATieAtTheLimitIsBrokenByPathNotByWalkOrder(): void {
		$folder = $this->folder('/Photos');
		$folder->method('getDirectoryListing')->willReturn([
			$this->file(1, '/Photos/z_tie.jpg'),
			$this->file(2, '/Photos/a_tie.jpg'),
			$this->file(3, '/Photos/m_early.jpg'),
		]);
		$metadata = [
			1 => $this->metadata(['photos-original_date_time' => 1_600_000_000]),
			2 => $this->metadata(['photos-original_date_time' => 1_600_000_000]),
			3 => $this->metadata(['photos-original_date_time' => 1_500_000_000]),
		];

		$listing = $this->service($this->rootWith(['/Photos' => $folder]), $metadata, 2)->list($this->user(), 'Photos', false);

		$this->assertSame([2, 3], array_column($this->entriesOf($listing), 'fileId'));
	}

	// spec: LISTING-001.6
	public function testARawPlusJpegCountsOnceAtTheLimit(): void {
		$folder = $this->folder('/Photos');
		$folder->method('getDirectoryListing')->willReturn([$this->file(1, '/Photos/a.jpg'), $this->file(2, '/Photos/a.nef'), $this->file(3, '/Photos/b.jpg')]);

		$listing = $this->service($this->rootWith(['/Photos' => $folder]), [], 2)->list($this->user(), 'Photos', false);

		$this->assertSame([1, 2, 3], array_column($this->entriesOf($listing), 'fileId'));
		$this->assertFalse($listing->jsonSerialize()['truncated']);
		$this->assertSame(2, $listing->jsonSerialize()['total']);
	}

	// spec: LISTING-001.24
	public function testACutInsideTheFilesOfOneBaseNameDropsThemAllAndStops(): void {
		$folder = $this->folder('/Photos');
		$folder->method('getDirectoryListing')->willReturn([
			$this->file(1, '/Photos/a.jpg'),
			$this->file(2, '/Photos/IMG.jpg'),
			$this->file(3, '/Photos/IMG.nef'),
			$this->file(4, '/Photos/IMG.cr3'),
			$this->file(5, '/Photos/z.jpg'),
		]);
		$metadata = [
			1 => $this->metadata(['photos-original_date_time' => 1_500_000_000]),
			2 => $this->metadata(['photos-original_date_time' => 1_550_000_000]),
			5 => $this->metadata(['photos-original_date_time' => 1_600_000_000]),
		];

		$listing = $this->service($this->rootWith(['/Photos' => $folder]), $metadata, 3)->list($this->user(), 'Photos', false);

		$this->assertSame([1], array_column($this->entriesOf($listing), 'fileId'));
		$this->assertTrue($listing->jsonSerialize()['truncated']);
		$this->assertSame(5, $listing->jsonSerialize()['total']);
	}

	// spec: LISTING-001.24
	public function testACutAfterTheFilesOfOneBaseNameKeepsThemAllAndTheirSidecars(): void {
		$folder = $this->folder('/Photos');
		$folder->method('getDirectoryListing')->willReturn([
			$this->file(1, '/Photos/a.jpg'),
			$this->file(2, '/Photos/IMG.jpg'),
			$this->file(3, '/Photos/IMG.nef'),
			$this->file(4, '/Photos/IMG.cr3'),
			$this->file(5, '/Photos/IMG.xmp'),
			$this->file(6, '/Photos/IMG.nef.xmp'),
			$this->file(7, '/Photos/z.jpg'),
		]);
		$metadata = [
			1 => $this->metadata(['photos-original_date_time' => 1_500_000_000]),
			2 => $this->metadata(['photos-original_date_time' => 1_550_000_000]),
			7 => $this->metadata(['photos-original_date_time' => 1_600_000_000]),
		];

		$listing = $this->service($this->rootWith(['/Photos' => $folder]), $metadata, 4)->list($this->user(), 'Photos', false);

		$this->assertSame([1, 2, 3, 4, 5, 6], array_column($this->entriesOf($listing), 'fileId'));
		$this->assertTrue($listing->jsonSerialize()['truncated']);
	}

	// spec: LISTING-001.24
	public function testARawWithoutACaptureTimeStaysWithItsJpeg(): void {
		$folder = $this->folder('/Photos');
		$folder->method('getDirectoryListing')->willReturn([
			$this->file(1, '/Photos/IMG.jpg'),
			$this->file(2, '/Photos/IMG.nef'),
			$this->file(3, '/Photos/IMG.cr3'),
			$this->file(4, '/Photos/m.jpg'),
			$this->file(5, '/Photos/z.jpg'),
		]);
		$metadata = [
			1 => $this->metadata(['photos-original_date_time' => 1_500_000_000]),
			4 => $this->metadata(['photos-original_date_time' => 1_510_000_000]),
			5 => $this->metadata(['photos-original_date_time' => 1_520_000_000]),
		];

		$listing = $this->service($this->rootWith(['/Photos' => $folder]), $metadata, 4)->list($this->user(), 'Photos', false);

		$this->assertSame([1, 2, 3, 4], array_column($this->entriesOf($listing), 'fileId'));
	}

	// spec: LISTING-001.24
	public function testAGroupOfFourHundredFilesIsKeptOrDroppedWhole(): void {
		$extensions = array_map(static fn (int $n): string => "e$n", range(1, 400));
		$group = array_map(fn (int $n): File => $this->file(10 + $n, "/Photos/IMG.e$n"), range(1, 400));
		$folder = $this->folder('/Photos');
		$folder->method('getDirectoryListing')->willReturn([$this->file(1, '/Photos/a.jpg'), ...$group, $this->file(2, '/Photos/z.jpg')]);
		$metadata = [
			1 => $this->metadata(['photos-original_date_time' => 1_500_000_000]),
			11 => $this->metadata(['photos-original_date_time' => 1_510_000_000]),
			2 => $this->metadata(['photos-original_date_time' => 1_520_000_000]),
		];
		$rules = PairingRules::fromRequest(null, ['jpg', ...$extensions], null, null);
		$root = $this->rootWith(['/Photos' => $folder]);

		$cut = $this->service($root, $metadata, 300)->list($this->user(), 'Photos', false, [], $rules);
		$whole = $this->service($root, $metadata, 401)->list($this->user(), 'Photos', false, [], $rules);

		$this->assertSame([1], array_column($this->entriesOf($cut), 'fileId'));
		$this->assertSame([1, ...range(11, 410)], array_column($this->entriesOf($whole), 'fileId'));
		$this->assertTrue($whole->jsonSerialize()['truncated']);
	}

	// spec: LISTING-001.24
	public function testOneBaseNameInTwoFoldersIsTwoGroups(): void {
		$files = [
			$this->file(1, '/Photos/a/IMG.jpg'),
			$this->file(2, '/Photos/a/IMG.nef'),
			$this->file(3, '/Photos/a/IMG.cr3'),
			$this->file(4, '/Photos/b/IMG.jpg'),
			$this->file(5, '/Photos/b/IMG.nef'),
			$this->file(6, '/Photos/b/IMG.cr3'),
		];
		$metadata = [
			4 => $this->metadata(['photos-original_date_time' => 1_500_000_000]),
			1 => $this->metadata(['photos-original_date_time' => 1_510_000_000]),
		];

		$listing = $this->service($this->rootWith(['/Photos' => $this->treeOf($files)]), $metadata, 3)->list($this->user(), 'Photos', true);
		$ids = array_column($this->entriesOf($listing), 'fileId');
		sort($ids);

		$this->assertSame([4, 5, 6], $ids);
	}

	// spec: LISTING-001.24
	public function testFilesOfOneBaseNameInTheRawAndRenderedSubfoldersAreOneGroup(): void {
		$files = [
			$this->file(1, '/Photos/JPG/a.jpg'),
			$this->file(2, '/Photos/JPG/IMG.jpg'),
			$this->file(3, '/Photos/JPG/IMG.jpeg'),
			$this->file(4, '/Photos/RAW/IMG.nef'),
		];
		$metadata = [
			1 => $this->metadata(['photos-original_date_time' => 1_500_000_000]),
			2 => $this->metadata(['photos-original_date_time' => 1_510_000_000]),
		];
		$rules = PairingRules::fromRequest(null, null, 'RAW', 'JPG');

		$listing = $this->service($this->rootWith(['/Photos' => $this->treeOf($files)]), $metadata, 3)->list($this->user(), 'Photos', true, [], $rules);

		$this->assertSame([1], array_column($this->entriesOf($listing), 'fileId'));
		$this->assertTrue($listing->jsonSerialize()['truncated']);
	}

	// spec: LISTING-001.24
	public function testAFirstGroupLargerThanTheLimitLeavesTheListingEmpty(): void {
		$folder = $this->folder('/Photos');
		$folder->method('getDirectoryListing')->willReturn([$this->file(1, '/Photos/IMG.jpg'), $this->file(2, '/Photos/IMG.jpeg'), $this->file(3, '/Photos/IMG.nef'), $this->file(4, '/Photos/z.jpg')]);
		$metadata = [1 => $this->metadata(['photos-original_date_time' => 1_500_000_000])];

		$listing = $this->service($this->rootWith(['/Photos' => $folder]), $metadata, 2)->list($this->user(), 'Photos', false);

		$this->assertSame([], $this->entriesOf($listing));
		$this->assertTrue($listing->jsonSerialize()['truncated']);
		$this->assertSame(4, $listing->jsonSerialize()['total']);
	}

	// spec: LISTING-001.24
	public function testNoLimitSplitsTheFilesOfOneBaseName(): void {
		$paths = ['a.jpg', 'a.nef', 'a.xmp', 'b.jpg', 'b.jpeg', 'b.nef', 'b.nef.xmp', 'b.xmp', 'c.cr3', 'c.nef', 'c.jpg', 'd.jpg', 'd_01.jpg.xmp', 'e.nef', 'e.xmp', 'f.xmp'];
		$files = array_map(fn (string $path, int $id): File => $this->file($id + 1, "/Photos/$path"), $paths, array_keys($paths));
		$metadata = [2 => $this->metadata(['photos-original_date_time' => 1_600_000_000]), 11 => $this->metadata(['photos-original_date_time' => 1_500_000_000]), 12 => $this->metadata(['photos-original_date_time' => 1_550_000_000])];
		$baseOf = static fn (string $path): string => explode('.', $path)[0];

		foreach (range(1, 9) as $limit) {
			$folder = $this->folder('/Photos');
			$folder->method('getDirectoryListing')->willReturn($files);
			$listing = $this->service($this->rootWith(['/Photos' => $folder]), $metadata, $limit)->list($this->user(), 'Photos', false);
			$kept = array_map(static fn (string $path): string => basename($path), array_column($this->entriesOf($listing), 'path'));

			foreach ($paths as $path) {
				$sameBase = array_filter($paths, static fn (string $other): bool => $baseOf($other) === $baseOf($path) || $baseOf($other) === $baseOf($path) . '_01');
				$this->assertSame(in_array($path, $kept, true), array_diff($sameBase, $kept) === [], "limit $limit splits $path");
			}
		}
	}

	/** @return list<File&\PHPUnit\Framework\MockObject\Stub> */
	private function files(int $count): array {
		return array_map(fn (int $id): File => $this->file($id, "/Photos/2024/IMG_$id.JPG"), range(1, $count));
	}

	// spec: LISTING-001.21
	public function testAWalkOverTheListedFileLimitAnswersTooLargeNotAPictureCut(): void {
		$photos = $this->treeOf($this->files(5));

		$this->expectException(ListingTooLargeException::class);

		$this->service($this->rootWith(['/Photos' => $photos]), [], 2, 4)->list($this->user(), 'Photos', true);
	}

	// spec: LISTING-001.21
	public function testExactlyTheListedFileLimitIsListedAndCutToThePictureLimit(): void {
		$photos = $this->treeOf($this->files(4));

		$listing = $this->service($this->rootWith(['/Photos' => $photos]), [], 2, 4)->list($this->user(), 'Photos', true);

		$this->assertSame([1, 2], array_column($this->entriesOf($listing), 'fileId'));
		$this->assertTrue($listing->jsonSerialize()['truncated']);
	}
}
