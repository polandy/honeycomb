<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Duplicates;

use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\FolderKind;
use OCA\Honeycomb\Domain\FolderPair;
use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\Service\Duplicates\DuplicateFinder;
use OCA\Honeycomb\Service\Duplicates\FolderLocks;
use OCA\Honeycomb\Service\Duplicates\FolderPairFinder;
use OCA\Honeycomb\Service\Duplicates\PairRules;
use OCA\Honeycomb\Service\Files\LibraryRoot;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Listing\PhotoFacts;
use OCA\Honeycomb\Service\Settings\LibraryRootsGuard;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Tests\Service\FakeContentHashStore;
use OCA\Honeycomb\Tests\Service\FakeDuplicateDismissalStore;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeFolderKindStore;
use OCA\Honeycomb\Tests\Service\FakeLibraryFiles;
use OCA\Honeycomb\Tests\Service\FakePairRuleStore;
use OCA\Honeycomb\Tests\Service\FakeReleasedFolders;
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCA\Honeycomb\Tests\Service\FakeXmpCacheStore;
use OCP\Config\IUserConfig;
use OCP\Constants;
use OCP\FilesMetadata\IFilesMetadataManager;
use PHPUnit\Framework\TestCase;

/**
 * @psalm-type WireSide = array{folderId: int, path: string, kind: string, overridden: bool, pictures: int, copies: int, bytes: int, coverage: int}
 * @psalm-type WirePair = array{id: string, groups: int, copies: int, bytes: int, savedBytes: int, tiers: array{exact: int, same: int}, decide: int, check: int, moreFolders: int, state: string, a: WireSide, b: WireSide}
 */
final class FolderPairFinderTest extends TestCase {
	use FakeFiles;

	private const string HASH = 'a5a5a5a5a5a5a5a5';

	private FakeLibraryFiles $files;
	private FakeContentHashStore $contentHashes;
	private FakeVisualHashStore $visualHashes;
	private FakeFlagStore $flags;
	private FakeXmpCacheStore $xmp;
	private FakeFolderKindStore $kinds;
	private FakeReleasedFolders $released;
	/** @var list<string> */
	private array $roots = ['/Photos'];
	/** @var list<list<int>> The file ids of each metadata request. */
	private array $metadataCalls = [];

	#[\Override]
	protected function setUp(): void {
		$this->files = new FakeLibraryFiles();
		$this->contentHashes = new FakeContentHashStore();
		$this->visualHashes = new FakeVisualHashStore();
		$this->flags = new FakeFlagStore();
		$this->xmp = new FakeXmpCacheStore();
		$this->kinds = new FakeFolderKindStore();
		$this->released = new FakeReleasedFolders();
	}

	private function finder(): FolderPairFinder {
		$config = $this->createStub(IUserConfig::class);
		$config->method('getValueString')->willReturnCallback(
			fn (string $userId, string $app, string $key, string $default = ''): string => $key === 'library_roots' && $this->roots !== [] ? json_encode($this->roots, JSON_THROW_ON_ERROR) : $default,
		);
		$manager = $this->createStub(IFilesMetadataManager::class);
		$manager->method('getMetadataForFiles')->willReturnCallback(/** @param list<int> $fileIds */ function (array $fileIds): array {
			$this->metadataCalls[] = $fileIds;
			return [];
		});
		$root = $this->rootWith(['/Photos' => $this->folder('/Photos', fileId: 500)]);
		$settings = new SettingsService($config);
		$folders = new UserFolderResolver($root);
		$rules = new PairRules(new FakePairRuleStore(), $settings, $folders, new LibraryRootsGuard($settings), $this->kinds, new FolderLocks($this->released));
		return new FolderPairFinder(new DuplicateFinder($settings, new LibraryRoot($folders), $this->files, $this->contentHashes, $this->visualHashes, $this->flags, $this->xmp, new PhotoFacts($manager), new FakeDuplicateDismissalStore(), $this->kinds, $rules));
	}

	/** @param array<int, string> $folders folder id => path below the root */
	private function folders(array $folders): void {
		foreach ($folders as $fileId => $path) {
			$this->files->folders[] = new LibraryFolder($fileId, $path, "e$fileId", Constants::PERMISSION_ALL);
		}
	}

	private function photo(int $fileId, int $parent, string $name, int $size = 100, ?string $sha = null, ?string $visual = null): void {
		$this->files->hashable[] = ['fileId' => $fileId, 'parent' => $parent, 'name' => $name, 'size' => $size, 'etag' => "e$fileId"];
		if ($sha !== null) {
			$this->contentHashes->rows[$fileId] = new ContentHash($fileId, "e$fileId", $size, $sha);
		}
		if ($visual !== null) {
			$this->visualHashes->rows[$fileId] = new VisualHash($fileId, "e$fileId", 1, $visual);
		}
	}

	private static function sha(int $n): string {
		return hash('sha256', (string)$n);
	}

	/**
	 * @param list<FolderPair> $pairs
	 * @return list<WirePair>
	 */
	private static function wire(array $pairs): array {
		/** @var list<WirePair> */
		return json_decode(json_encode($pairs, JSON_THROW_ON_ERROR), true);
	}

	// spec: DUPLICATES-008.13
	public function testAPairCountsItsSharedGroupsPerSide(): void {
		$this->folders([501 => '/DCIM', 502 => '/2020/2020-08 Gardasee']);
		$this->photo(1, 501, 'a.jpg', sha: self::sha(1));
		$this->photo(2, 501, 'b.jpg', sha: self::sha(2));
		$this->photo(3, 502, 'a.jpg', sha: self::sha(1));
		$this->photo(4, 502, 'b.jpg', sha: self::sha(2));
		$this->photo(5, 502, 'c.jpg', sha: self::sha(3));
		$this->photo(6, 502, 'd.jpg');

		$this->assertSame([[
			'id' => '502-501', 'groups' => 2, 'copies' => 4, 'bytes' => 400, 'savedBytes' => 200,
			'tiers' => ['exact' => 2, 'same' => 0], 'decide' => 0, 'check' => 0, 'moreFolders' => 0, 'state' => 'no-rule', 'keep' => null,
			'a' => ['folderId' => 502, 'path' => 'Photos/2020/2020-08 Gardasee', 'kind' => 'trip', 'overridden' => false, 'pictures' => 4, 'copies' => 2, 'bytes' => 200, 'coverage' => 50],
			'b' => ['folderId' => 501, 'path' => 'Photos/DCIM', 'kind' => 'backup', 'overridden' => false, 'pictures' => 2, 'copies' => 2, 'bytes' => 200, 'coverage' => 100],
		]], self::wire($this->finder()->pairs($this->user(), '')));
	}

	// spec: DUPLICATES-008.14
	public function testAGroupInThreeFoldersCountsTowardEachPair(): void {
		$this->folders([501 => '/A', 502 => '/B', 503 => '/C']);
		$this->photo(1, 501, 'x.jpg', sha: self::sha(1));
		$this->photo(2, 502, 'x.jpg', sha: self::sha(1));
		$this->photo(3, 503, 'x.jpg', sha: self::sha(1));
		$this->photo(4, 501, 'y.jpg', sha: self::sha(2));
		$this->photo(5, 502, 'y.jpg', sha: self::sha(2));

		$pairs = self::wire($this->finder()->pairs($this->user(), ''));

		$this->assertSame(
			[['501-502', 2, 1], ['501-503', 1, 1], ['502-503', 1, 1]],
			array_map(static fn (array $pair): array => [$pair['id'], $pair['groups'], $pair['moreFolders']], $pairs),
		);
	}

	// spec: DUPLICATES-008.14
	public function testAGroupWithinOneFolderFormsNoPair(): void {
		$this->folders([501 => '/A']);
		$this->photo(1, 501, 'x.jpg', sha: self::sha(1));
		$this->photo(2, 501, 'x (1).jpg', sha: self::sha(1));

		$this->assertSame([], $this->finder()->pairs($this->user(), ''));
	}

	// spec: DUPLICATES-008.15
	public function testCoverageRoundsDown(): void {
		$this->folders([501 => '/A', 502 => '/B']);
		$this->photo(1, 501, 'x.jpg', sha: self::sha(1));
		$this->photo(2, 501, 'y.jpg', sha: self::sha(2));
		$this->photo(3, 501, 'z.jpg', sha: self::sha(3));
		$this->photo(4, 502, 'x.jpg', sha: self::sha(1));
		$this->photo(5, 502, 'y.jpg', sha: self::sha(2));

		$pair = self::wire($this->finder()->pairs($this->user(), ''))[0];

		$this->assertSame([66, 100], [$pair['a']['coverage'], $pair['b']['coverage']]);
	}

	// spec: DUPLICATES-008.16
	public function testAnOverrideCountsAndASelectionFolderLocksThePair(): void {
		$this->folders([501 => '/Auswahl 2011', 502 => '/Export']);
		$this->photo(1, 501, 'x.jpg', sha: self::sha(1));
		$this->photo(2, 502, 'x.jpg', sha: self::sha(1));
		$this->kinds->rows['alice'][502] = FolderKind::Trip;
		$this->kinds->rows['bob'][501] = FolderKind::Backup;

		$pair = self::wire($this->finder()->pairs($this->user(), ''))[0];

		$this->assertSame(['502-501', 'selection'], [$pair['id'], $pair['state']]);
		$this->assertSame([502, 'trip', true], [$pair['a']['folderId'], $pair['a']['kind'], $pair['a']['overridden']]);
		$this->assertSame([501, 'selection', false], [$pair['b']['folderId'], $pair['b']['kind'], $pair['b']['overridden']]);
	}

	// spec: DUPLICATES-006.14
	public function testAResolvedSelectionFolderNoLongerLocksThePairNorItsCopy(): void {
		$this->folders([501 => '/Auswahl 2011', 502 => '/Export']);
		$this->photo(1, 501, 'x.jpg', sha: self::sha(1));
		$this->photo(2, 502, 'x.jpg', sha: self::sha(1));
		$this->released->ids['alice'] = [501];

		$pair = self::wire($this->finder()->pairs($this->user(), ''))[0];

		$this->assertSame('no-rule', $pair['state']);
	}

	// spec: DUPLICATES-008.17
	public function testCountsTheStatusesAndTiersAndOrdersBySpaceToFree(): void {
		$this->folders([501 => '/A', 502 => '/B', 503 => '/C', 504 => '/D']);
		$this->photo(1, 501, 'p.jpg', sha: self::sha(1));
		$this->photo(2, 502, 'p.jpg', sha: self::sha(1));
		$this->flags->rows[1] = new FileFlag(1, Flag::Picked, false, 1);
		$this->flags->rows[2] = new FileFlag(2, Flag::Rejected, false, 1);
		$this->photo(3, 501, 'q.jpg', visual: self::HASH);
		$this->photo(4, 501, 'q.cr3');
		$this->photo(5, 502, 'r.jpg', visual: self::HASH);
		$this->photo(6, 503, 'big.jpg', 1000, sha: self::sha(2));
		$this->photo(7, 504, 'big.jpg', 1000, sha: self::sha(2));

		$pairs = self::wire($this->finder()->pairs($this->user(), ''));

		$this->assertSame(['503-504', '501-502'], array_column($pairs, 'id'));
		$this->assertSame([1000, 200], array_column($pairs, 'savedBytes'));
		$this->assertSame([1, 1, ['exact' => 1, 'same' => 1], 'no-rule'], [$pairs[1]['decide'], $pairs[1]['check'], $pairs[1]['tiers'], $pairs[1]['state']]);
	}

	// spec: DUPLICATES-008.19
	public function testWithoutLibraryRootsThereIsNoPair(): void {
		$this->roots = [];

		$this->assertSame([], $this->finder()->pairs($this->user(), ''));
	}

	// spec: DUPLICATES-008.19
	public function testAStaleHashTakesNoPart(): void {
		$this->folders([501 => '/A', 502 => '/B']);
		$this->photo(1, 501, 'x.jpg', sha: self::sha(1));
		$this->photo(2, 502, 'x.jpg');
		$this->contentHashes->rows[2] = new ContentHash(2, 'old', 100, self::sha(1));

		$this->assertSame([], $this->finder()->pairs($this->user(), ''));
	}

	// spec: DUPLICATES-008.20
	public function testALibraryOf50000PhotosIsCountedReadingEachStoreOnce(): void {
		$folders = [];
		foreach (range(0, 99) as $index) {
			$folders[1000 + $index] = "/f$index";
		}
		$this->folders($folders);
		foreach (range(0, 49_999) as $index) {
			$this->photo($index + 1, 1000 + intdiv($index, 500), "IMG_$index.jpg", sha: self::sha($index % 25_000));
		}

		$pairs = self::wire($this->finder()->pairs($this->user(), ''));

		$this->assertCount(50, $pairs);
		$this->assertSame([500], array_values(array_unique(array_column($pairs, 'groups'))));
		$this->assertSame([100], array_values(array_unique(array_merge(array_column(array_column($pairs, 'a'), 'coverage'), array_column(array_column($pairs, 'b'), 'coverage')))));
		$this->assertSame([1, 1, 1, 1, 1], [count($this->contentHashes->findCalls), count($this->visualHashes->findCalls), count($this->flags->findCalls), count($this->xmp->findCalls), $this->kinds->overrideCalls]);
		$this->assertCount(50, $this->metadataCalls);
	}
}
