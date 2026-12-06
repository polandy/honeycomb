<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Listing;

use OCA\Honeycomb\Domain\Limits;
use OCA\Honeycomb\Domain\ListedFile;
use OCA\Honeycomb\Domain\Store\ListedFiles;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Listing\EntryFactory;
use OCA\Honeycomb\Service\Listing\ListingService;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeQualityStore;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCP\Files\Folder;
use OCP\FilesMetadata\IFilesMetadataManager;
use PHPUnit\Framework\TestCase;

final class ListingServiceScaleTest extends TestCase {
	use FakeFiles;

	private const int PAGE = 1_000;
	private const int MIB = 1_048_576;
	/** What the listing adds to the memory in use; it added over 300 MiB while it held every file of the set. */
	private const int PEAK_MIB = 110;

	/** A set at the listed file limit: one JPEG and one RAW per picture, 60,000 pictures. */
	private function setAtTheListedFileLimit(): ListedFiles {
		return new class implements ListedFiles {
			#[\Override]
			public function pages(Folder $userFolder, Folder $folder, bool $subfolders, array $excluded): iterable {
				for ($page = 0; $page < Limits::LISTED_FILES / 1_000; $page++) {
					$rows = [];
					for ($i = 0; $i < 1_000; $i++) {
						$id = $page * 1_000 + $i + 1;
						$picture = intdiv($id - 1, 2);
						$rows[] = new ListedFile($id, sprintf('/Photos/%03d/%05d/IMG_%06d.%s', intdiv($picture, 5_000), intdiv($picture, 50), $picture, $id % 2 === 1 ? 'JPG' : 'CR2'), 5_000_000, 1_700_000_000, (string)$id, $id % 2 === 1 ? 'image/jpeg' : 'image/x-dcraw', 31, true);
					}
					yield $rows;
				}
			}
		};
	}

	// spec: LISTING-001.25
	public function testASetAtTheListedFileLimitIsCutToThePictureLimitWithoutHoldingEveryFile(): void {
		$manager = $this->createStub(IFilesMetadataManager::class);
		$manager->method('getMetadataForFiles')->willReturn([]);
		$service = new ListingService(
			new UserFolderResolver($this->rootWith(['/Photos' => $this->folder('/Photos')])),
			$this->setAtTheListedFileLimit(),
			new EntryFactory($manager, new FakeVisualHashStore(), new FakeFlagStore(), new FakeQualityStore()),
			$this->noBackfill(),
		);
		memory_reset_peak_usage();
		$before = memory_get_usage();

		$listing = $service->list($this->user(), 'Photos', true);
		$peak = (memory_get_peak_usage() - $before) / self::MIB;

		$answer = $listing->jsonSerialize();
		$this->assertTrue($answer['truncated']);
		$this->assertSame(Limits::LISTED_FILES / 2, $answer['total']);
		$this->assertSame(range(1, Limits::PICTURES * 2), array_column($this->entriesOf($listing), 'fileId'));
		$this->assertLessThan(self::PEAK_MIB, $peak, sprintf('peak %.0f MiB', $peak));
	}
}
