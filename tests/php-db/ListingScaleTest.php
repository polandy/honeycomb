<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Domain\Limits;
use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\Domain\PairingRules;
use OCA\Honeycomb\Service\Folder\FolderService;
use OCA\Honeycomb\Service\Search\SearchService;
use OCA\Honeycomb\Service\Source\FolderPictureSource;
use OCA\Honeycomb\Service\Xmp\XmpCacheService;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\IConfig;
use OCP\IUser;
use OCP\IUserManager;
use OCP\Server;
use PHPUnit\Framework\Attributes\Group;

/** The database queries and peak memory of the listing and the saves over 50,000 files stay under their budgets (`docs/dev/performance.md` Scale budgets). */
#[Group('scale')]
final class ListingScaleTest extends DbTestCase {
	private const string USER = 'honeycomb-scale';
	private const string PASSWORD = 'honeycomb-scale-Passw0rd-long!';
	private const string FIXTURE = 'scale';
	private const int FOLDERS = 500;
	private const int PAIRS_PER_FOLDER = 50;
	private const int PAIRS = self::FOLDERS * self::PAIRS_PER_FOLDER;
	private const int MIB = 1_048_576;

	// The measured value plus 25 %; raised only in a pull request that says why (docs/dev/performance.md Scale budgets).
	private const int LISTING_QUERIES = 430;
	private const int LISTING_MIB = 104;
	private const int PICKER_COUNT_QUERIES = 8;
	private const int PICKER_COUNT_MIB = 55;
	private const int FLAG_SAVE_QUERIES = 825;
	private const int FLAG_SAVE_MIB = 162;
	private const int XMP_SAVE_QUERIES = 31_327;
	private const int XMP_SAVE_MIB = 110;
	private const int XMP_LOOKUP_QUERIES = 75;
	private const int XMP_LOOKUP_MIB = 49;
	private const int SEARCH_FIRST_PAGE_QUERIES = 5;
	private const int SEARCH_FIRST_PAGE_MIB = 3;
	private const int SEARCH_WALK_QUERIES = 250;
	private const int SEARCH_WALK_MIB = 2;

	/** @var list<int> the file ids of the fixture, JPEG and RAW */
	private static array $fileIds = [];

	#[\Override]
	public static function setUpBeforeClass(): void {
		parent::setUpBeforeClass();
		$users = Server::get(IUserManager::class);
		$users->get(self::USER)?->delete();
		$users->createUser(self::USER, self::PASSWORD);
		$root = Server::get(IRootFolder::class)->getUserFolder(self::USER)->newFolder(self::FIXTURE);
		for ($folder = 0; $folder < self::FOLDERS; $folder++) {
			$directory = $root->newFolder(sprintf('%03d', $folder));
			$local = (string)$directory->getStorage()->getLocalFile($directory->getInternalPath());
			for ($pair = 0; $pair < self::PAIRS_PER_FOLDER; $pair++) {
				touch(sprintf('%s/IMG_%02d.jpg', $local, $pair));
				touch(sprintf('%s/IMG_%02d.cr2', $local, $pair));
			}
		}
		$root->getStorage()->getScanner()->scan($root->getInternalPath());
		foreach ($root->getDirectoryListing() as $directory) {
			assert($directory instanceof Folder);
			foreach ($directory->getDirectoryListing() as $file) {
				assert($file instanceof File);
				self::$fileIds[] = $file->getId();
			}
		}
	}

	#[\Override]
	public static function tearDownAfterClass(): void {
		Server::get(IUserManager::class)->get(self::USER)?->delete();
		self::$fileIds = [];
		parent::tearDownAfterClass();
	}

	public function testTheFixtureHoldsEveryFile(): void {
		$this->assertCount(2 * self::PAIRS, self::$fileIds);
	}

	public function testTheListingOfTheWholeFolderSetIsCutNotRefused(): void {
		$source = Server::get(FolderPictureSource::class);
		$query = ['path' => '/' . self::FIXTURE, 'subfolders' => true, 'excluded' => [], 'pairing' => PairingRules::defaults()];

		$listing = $this->measured('entries listing', self::LISTING_QUERIES, self::LISTING_MIB, static fn (): array => $source->listing(self::user(), $query)->jsonSerialize());

		$this->assertTrue($listing['truncated']);
		$this->assertSame(self::PAIRS, $listing['total']);
		$this->assertCount(2 * Limits::PICTURES, $listing['entries']);
	}

	// spec: LISTING-001.22
	public function testASmallerFolderSetListsWithinTheSameBudget(): void {
		$source = Server::get(FolderPictureSource::class);
		$excluded = array_map(static fn (int $folder): string => sprintf('/%s/%03d', self::FIXTURE, $folder), range(0, self::FOLDERS / 5 - 1));
		$query = ['path' => '/' . self::FIXTURE, 'subfolders' => true, 'excluded' => $excluded, 'pairing' => PairingRules::defaults()];

		$listing = $this->measured('entries listing of four fifths', self::LISTING_QUERIES, self::LISTING_MIB, static fn (): array => $source->listing(self::user(), $query)->jsonSerialize());

		$this->assertFalse($listing['truncated']);
		$this->assertSame(self::PAIRS * 4 / 5, $listing['total']);
		$this->assertCount(2 * self::PAIRS * 4 / 5, $listing['entries']);
	}

	public function testThePickerCountsThePicturesBelowTheRoot(): void {
		$folders = Server::get(FolderService::class);

		$children = $this->measured('picker count', self::PICKER_COUNT_QUERIES, self::PICKER_COUNT_MIB, static fn (): array => $folders->children(self::user(), '/', PairingExtensions::defaults()));

		$fixture = array_values(array_filter($children, static fn (array $child): bool => $child['path'] === '/' . self::FIXTURE));
		$this->assertSame(self::PAIRS, $fixture[0]['picturesBelow'] ?? null);
	}

	public function testAFlagSaveOfTheLargestRequestFlagsEveryFile(): void {
		$source = Server::get(FolderPictureSource::class);
		$items = array_map(static fn (int $fileId): array => ['fileId' => $fileId, 'flag' => 'picked', 'keepRaw' => false], self::requestIds(Limits::ENTRIES));

		$answer = $this->measured('flag save', self::FLAG_SAVE_QUERIES, self::FLAG_SAVE_MIB, static fn (): array => $source->decide(self::user(), $items)->jsonSerialize());

		$this->assertCount(2 * self::PAIRS, $answer['saved']);
	}

	public function testAnXmpCacheSaveOfTheLargestRequestStoresEveryJpeg(): void {
		$cache = Server::get(XmpCacheService::class);
		$rows = self::xmpRows();

		$saved = $this->measured('XMP cache save', self::XMP_SAVE_QUERIES, self::XMP_SAVE_MIB, static fn (): array => $cache->save(self::user(), $rows));

		$this->assertCount(self::PAIRS, $saved);
	}

	public function testAnXmpCacheLookupOfTheLargestRequestFindsEveryJpeg(): void {
		$cache = Server::get(XmpCacheService::class);
		$cache->save(self::user(), self::xmpRows());
		$fileIds = self::requestIds(XmpCacheService::LIMIT);

		$found = $this->measured('XMP cache lookup', self::XMP_LOOKUP_QUERIES, self::XMP_LOOKUP_MIB, static fn (): array => $cache->lookup(self::user(), $fileIds));

		$this->assertCount(self::PAIRS, $found);
	}

	// spec: SEARCH-004.13
	public function testTheFirstSearchPageReadsOnePageOfRows(): void {
		$search = Server::get(SearchService::class);

		$page = $this->measured('search first page', self::SEARCH_FIRST_PAGE_QUERIES, self::SEARCH_FIRST_PAGE_MIB, static fn (): array => $search->page(self::user(), 'img', '', '', ''));

		$this->assertSame(SearchService::PAGE_ROWS / 2, $page['scanned']);
		$this->assertNotNull($page['nextCursor']);
	}

	// spec: SEARCH-004.3, SEARCH-004.13
	public function testASearchThatMatchesNothingWalksEveryFileInPages(): void {
		$search = Server::get(SearchService::class);

		[$pages, $scanned] = $this->measured('search walk', self::SEARCH_WALK_QUERIES, self::SEARCH_WALK_MIB, static function () use ($search): array {
			$pages = 0;
			$scanned = 0;
			$cursor = '';
			do {
				$page = $search->page(self::user(), 'zzzz', '', '', $cursor);
				$pages++;
				$scanned += $page['scanned'];
				$cursor = (string)$page['nextCursor'];
			} while ($cursor !== '');
			return [$pages, $scanned];
		});

		$this->assertSame(self::PAIRS, $scanned);
		$this->assertSame((int)ceil(2 * self::PAIRS / SearchService::PAGE_ROWS), $pages);
	}

	/**
	 * Runs `$run` twice, so caches other tests warmed in a random order count for none, and checks the queries and the allocated peak memory of the second run against the budgets.
	 * @template T
	 * @param callable(): T $run
	 * @return T
	 */
	private function measured(string $measure, int $queryLimit, int $mibLimit, callable $run): mixed {
		$run();
		gc_collect_cycles();
		memory_reset_peak_usage();
		$base = memory_get_usage();
		[$result, $queries] = (new QueryCounter(Server::get(IConfig::class)))->count($run);
		$mib = (int)ceil((memory_get_peak_usage() - $base) / self::MIB);
		fwrite(STDERR, sprintf("\n%s on %s: %d queries, %d MiB\n", $measure, $this->db->getDatabaseProvider(), $queries, $mib));
		$this->assertLessThanOrEqual($queryLimit, $queries, "$measure: $queries queries, limit $queryLimit");
		$this->assertLessThanOrEqual($mibLimit, $mib, "$measure: $mib MiB peak memory, limit $mibLimit MiB");
		return $result;
	}

	private static function user(): IUser {
		return Server::get(IUserManager::class)->get(self::USER) ?? throw new \LogicException('The fixture user is gone');
	}

	/**
	 * The fixture's file ids, filled up to `$size` with ids no file has, as the largest request carries.
	 * @return list<int>
	 */
	private static function requestIds(int $size): array {
		$absent = max([0, ...self::$fileIds]) + 1;
		return [...self::$fileIds, ...range($absent, $absent + $size - count(self::$fileIds) - 1)];
	}

	/**
	 * Embedded rows of the largest save; only the JPEGs reach one.
	 * @return list<array<string, mixed>>
	 */
	private static function xmpRows(): array {
		return array_map(static fn (int $fileId): array => ['fileId' => $fileId, 'kind' => 'embedded', 'etag' => "etag-$fileId", 'reader' => 1, 'state' => 'read', 'reason' => null, 'rating' => 3, 'flag' => 'picked', 'colourLabel' => null, 'keepRaw' => null, 'tags' => ['bird', 'sky']], self::requestIds(XmpCacheService::LIMIT));
	}
}
