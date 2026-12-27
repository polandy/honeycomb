<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Duplicates;

use OCA\Honeycomb\Domain\ColourLabel;
use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\DuplicateCopy;
use OCA\Honeycomb\Domain\DuplicateGroup;
use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\Domain\XmpCacheRow;
use OCA\Honeycomb\Domain\XmpReadState;
use OCA\Honeycomb\Domain\XmpSource;
use OCA\Honeycomb\Service\Duplicates\DuplicateFinder;
use OCA\Honeycomb\Service\Duplicates\PairRules;
use OCA\Honeycomb\Service\Files\LibraryRoot;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Listing\CaptureTimes;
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
use OCA\Honeycomb\Tests\Service\FakeVisualHashStore;
use OCA\Honeycomb\Tests\Service\FakeXmpCacheStore;
use OCP\Config\IUserConfig;
use OCP\Constants;
use OCP\FilesMetadata\IFilesMetadataManager;
use OCP\FilesMetadata\Model\IFilesMetadata;
use PHPUnit\Framework\TestCase;

final class DuplicateFinderTest extends TestCase {
	use FakeFiles;

	private const string SHA = '1111111111111111111111111111111111111111111111111111111111111111';
	private const string HASH = 'a5a5a5a5a5a5a5a5';

	private FakeLibraryFiles $files;
	private FakeContentHashStore $contentHashes;
	private FakeVisualHashStore $visualHashes;
	private FakeFlagStore $flags;
	private FakeXmpCacheStore $xmp;
	private FakeDuplicateDismissalStore $dismissals;
	/** @var array<int, IFilesMetadata> */
	private array $metadata = [];
	/** @var list<string> */
	private array $roots = ['/Photos'];
	/** @var list<string> */
	private array $priority = [];
	private FakePairRuleStore $rules;
	/** @var list<list<int>> The file ids of each metadata request. */
	private array $metadataCalls = [];

	#[\Override]
	protected function setUp(): void {
		$this->files = new FakeLibraryFiles();
		$this->files->folders = [
			new LibraryFolder(500, '', 'r', Constants::PERMISSION_ALL),
			new LibraryFolder(501, '/2026', 'f', Constants::PERMISSION_ALL),
			new LibraryFolder(502, '/Backup', 'b', Constants::PERMISSION_ALL),
		];
		$this->contentHashes = new FakeContentHashStore();
		$this->visualHashes = new FakeVisualHashStore();
		$this->flags = new FakeFlagStore();
		$this->xmp = new FakeXmpCacheStore();
		$this->dismissals = new FakeDuplicateDismissalStore();
		$this->rules = new FakePairRuleStore();
	}

	private function finder(): DuplicateFinder {
		$config = $this->createStub(IUserConfig::class);
		$config->method('getValueString')->willReturnCallback(
			fn (string $userId, string $app, string $key, string $default = ''): string => match (true) {
				$key === 'library_roots' && $this->roots !== [] => json_encode($this->roots, JSON_THROW_ON_ERROR),
				$key === 'duplicate_folders' && $this->priority !== [] => json_encode($this->priority, JSON_THROW_ON_ERROR),
				default => $default,
			},
		);
		$manager = $this->createStub(IFilesMetadataManager::class);
		$manager->method('getMetadataForFiles')->willReturnCallback(/** @param list<int> $fileIds */ function (array $fileIds): array {
			$this->metadataCalls[] = $fileIds;
			return array_intersect_key($this->metadata, array_flip($fileIds));
		});
		$config->method('deleteUserConfig')->willReturnCallback(function (): void {
			$this->priority = [];
		});
		$root = $this->rootWith(['/Photos' => $this->folder('/Photos', fileId: 500), '/Photos/Backup' => $this->folder('/Photos/Backup', fileId: 502)]);
		$settings = new SettingsService($config);
		$folders = new UserFolderResolver($root);
		$kinds = new FakeFolderKindStore();
		$rules = new PairRules($this->rules, $settings, $folders, new LibraryRootsGuard($settings), $kinds);
		return new DuplicateFinder($settings, new LibraryRoot($folders), $this->files, $this->contentHashes, $this->visualHashes, $this->flags, $this->xmp, new PhotoFacts($manager), $this->dismissals, $kinds, $rules);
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

	private function sidecar(int $fileId, int $parent, string $name): void {
		$this->files->sidecars[] = ['fileId' => $fileId, 'parent' => $parent, 'name' => $name, 'size' => 7, 'etag' => "e$fileId"];
	}

	/**
	 * @param list<DuplicateGroup> $groups
	 * @return list<list<int>> the lead file ids of each group
	 */
	private static function leads(array $groups): array {
		return array_map(static fn (DuplicateGroup $group): array => array_map(static fn (DuplicateCopy $copy): int => $copy->lead, $group->copies), $groups);
	}

	// spec: DUPLICATES-005.6
	public function testADismissedGroupIsLeftOutUntilAFileOfItChanges(): void {
		$this->photo(1, 501, 'a.jpg', sha: self::SHA);
		$this->photo(5, 502, 'a.jpg', sha: self::SHA);
		$id = $this->finder()->groups($this->user(), '')[0]->id;
		$this->dismissals->dismiss('alice', $id, 1);

		$this->assertSame([], $this->finder()->groups($this->user(), ''));

		$this->files->hashable = [];
		$this->contentHashes->rows = [];
		$this->photo(1, 501, 'a.jpg', sha: self::SHA);
		$this->photo(6, 502, 'a.jpg', sha: self::SHA);
		$this->assertSame([[1, 6]], self::leads($this->finder()->groups($this->user(), '')));
	}

	// spec: DUPLICATES-005.6
	public function testAnotherUsersDismissalHidesNothing(): void {
		$this->photo(1, 501, 'a.jpg', sha: self::SHA);
		$this->photo(5, 502, 'a.jpg', sha: self::SHA);
		$id = $this->finder()->groups($this->user(), '')[0]->id;
		$this->dismissals->dismiss('bob', $id, 1);

		$this->assertSame([[1, 5]], self::leads($this->finder()->groups($this->user(), '')));
	}

	// spec: DUPLICATES-002.13
	public function testAListingReadsEachStoreOnceWhateverTheLibrarysSize(): void {
		foreach (range(1, 400) as $index) {
			$this->photo($index, $index % 2 === 0 ? 501 : 502, "IMG_$index.jpg", sha: $index % 4 < 2 ? hash('sha256', (string)($index % 50)) : null, visual: sprintf('%016x', $index * 7919));
		}

		$groups = $this->finder()->groups($this->user(), '');

		$this->assertNotSame([], $groups);
		$this->assertCount(2, $this->files->hashCalls);
		$this->assertSame([1, 1, 1, 1, 1], [count($this->contentHashes->findCalls), count($this->visualHashes->findCalls), count($this->flags->findCalls), count($this->xmp->findCalls), count($this->metadataCalls)]);
	}

	// spec: DUPLICATES-002.1, DUPLICATES-002.10
	public function testGroupsTheCopiesOfTheLibraryRootWithTheirFiles(): void {
		$this->photo(1, 501, 'a.jpg', sha: self::SHA);
		$this->photo(2, 501, 'a.cr3', 300);
		$this->sidecar(3, 501, 'a.cr3.xmp');
		$this->sidecar(4, 501, 'a.xmp');
		$this->photo(5, 502, 'a.jpg', sha: self::SHA);
		$this->sidecar(8, 502, 'notes.xmp');

		$groups = $this->finder()->groups($this->user(), '');

		$this->assertSame([[1, 5]], self::leads($groups));
		$copy = $groups[0]->jsonSerialize()['copies'][0];
		$this->assertSame('Photos/2026', $copy['folder']);
		$this->assertSame([
			['fileId' => 1, 'name' => 'a.jpg', 'size' => 100, 'etag' => 'e1', 'role' => 'rendered'],
			['fileId' => 2, 'name' => 'a.cr3', 'size' => 300, 'etag' => 'e2', 'role' => 'raw'],
			['fileId' => 3, 'name' => 'a.cr3.xmp', 'size' => 7, 'etag' => 'e3', 'role' => 'sidecar'],
			['fileId' => 4, 'name' => 'a.xmp', 'size' => 7, 'etag' => 'e4', 'role' => 'sidecar'],
		], $copy['files']);
		$this->assertSame('Photos/Backup', $groups[0]->jsonSerialize()['copies'][1]['folder']);
		$this->assertSame(0, $groups[0]->keeper);
	}

	// spec: DUPLICATES-002.5, DUPLICATES-007.8
	public function testTheMigratedFolderPriorityOfTheUserPicksTheKeeper(): void {
		$this->photo(1, 501, 'a.jpg', sha: self::SHA);
		$this->photo(5, 502, 'a.jpg', sha: self::SHA);
		$this->assertSame([0, 'oldest'], $this->keeperAndRule());

		$this->priority = ['/Photos/Backup'];

		$this->assertSame([1, 'folder'], $this->keeperAndRule());
		$this->assertSame([], $this->priority);
		$this->assertCount(1, $this->rules->rules('alice'));
	}

	/** @return array{int|null, string|null} */
	private function keeperAndRule(): array {
		$group = $this->finder()->groups($this->user(), '')[0]->jsonSerialize();
		return [$group['keeper'], $group['rule']];
	}

	// spec: DUPLICATES-002.1
	public function testAHashOfAnotherEtagOrMethodTakesNoPart(): void {
		$this->photo(1, 501, 'a.jpg', sha: self::SHA, visual: self::HASH);
		$this->photo(5, 502, 'a.jpg');
		$this->contentHashes->rows[5] = new ContentHash(5, 'old', 100, self::SHA);
		$this->visualHashes->rows[5] = new VisualHash(5, 'e5', 2, self::HASH);

		$this->assertSame([], $this->finder()->groups($this->user(), ''));
	}

	public function testTheFactsComeFromTheMetadataTheFlagsAndTheXmpCache(): void {
		$this->photo(1, 501, 'a.jpg', visual: self::HASH);
		$this->photo(2, 501, 'a.cr3');
		$this->sidecar(3, 501, 'a.cr3.xmp');
		$this->photo(5, 502, 'b.jpg', visual: self::HASH);
		$this->photo(9, 500, 'lonely.jpg', visual: 'ffffffff00000000');
		$this->metadata[1] = $this->metadata([
			CaptureTimes::KEY => 1_700_000_000,
			'photos-size' => ['width' => 6000, 'height' => 4000],
			'photos-ifd0' => ['Make' => 'Canon', 'Model' => 'EOS R5', 'Software' => 'Firmware 1.0'],
		]);
		$this->metadata[5] = $this->metadata([
			CaptureTimes::KEY => 1_700_000_000,
			'photos-size' => ['width' => '2048', 'height' => '1365'],
			'photos-ifd0' => ['Make' => 'Canon', 'Model' => 'EOS R5', 'Software' => 'GIMP 2.10'],
		]);
		$this->flags->rows[2] = new FileFlag(2, Flag::Picked, true, 10);
		$this->xmp->rows['alice'][3] = new XmpCacheRow(3, XmpSource::Sidecar, 'e3', 1, XmpReadState::Read, null, 4, Flag::Picked, ColourLabel::Green, true, ['Alps', 'Trip']);
		$this->xmp->rows['alice'][5] = new XmpCacheRow(5, XmpSource::Embedded, 'old', 1, XmpReadState::Read, null, 5, null, null, null, ['Stale']);

		$groups = $this->finder()->groups($this->user(), '');

		$this->assertSame([[1, 5]], self::leads($groups));
		$copies = $groups[0]->jsonSerialize()['copies'];
		$this->assertSame(
			[6000, 4000, 1_700_000_000, 'Canon EOS R5', false, 'picked', true, 4, 'green', ['Alps', 'Trip']],
			[$copies[0]['width'], $copies[0]['height'], $copies[0]['captureTime'], $copies[0]['camera'], $copies[0]['export'], $copies[0]['flag'], $copies[0]['keepRaw'], $copies[0]['rating'], $copies[0]['colourLabel'], $copies[0]['tags']],
		);
		$this->assertSame([2048, 1365, true, null, null, []], [$copies[1]['width'], $copies[1]['height'], $copies[1]['export'], $copies[1]['flag'], $copies[1]['rating'], $copies[1]['tags']]);
		$this->assertNotContains(9, array_merge(...$this->metadataCalls));
	}

	// spec: DUPLICATES-002.20
	public function testARawBesideTheLeadIsComparedByItsStoredHashOfTheCurrentEtag(): void {
		$raw = str_repeat('2', 64);
		$this->photo(1, 501, 'a.jpg', sha: self::SHA);
		$this->photo(2, 501, 'a.cr3', 300, sha: $raw);
		$this->photo(5, 502, 'a.jpg', sha: self::SHA);
		$this->photo(6, 502, 'a.cr3', 300, sha: $raw);
		$read = fn (): array => array_map(static fn (DuplicateGroup $group): array => [$group->tier->value, $group->status->value, $group->reason], $this->finder()->groups($this->user(), ''));

		$this->assertSame([['exact', 'clear', null]], $read());

		$this->contentHashes->rows[6] = new ContentHash(6, 'old', 300, $raw);
		$this->assertSame([['same', 'decide', 'raw-differs']], $read());
	}

	// spec: DUPLICATES-002.11
	public function testTheSubSecondOfTheMetadataSeparatesBurstFrames(): void {
		$this->photo(1, 501, 'a.jpg', visual: self::HASH);
		$this->photo(5, 501, 'b.jpg', visual: self::HASH);
		$this->photo(7, 502, 'a.jpg', visual: self::HASH);
		foreach ([1 => '12', 5 => '64', 7 => '120'] as $fileId => $subSec) {
			$this->metadata[$fileId] = $this->metadata([CaptureTimes::KEY => 1_700_000_000, 'photos-exif' => ['SubSecTimeOriginal' => $subSec]]);
		}

		$this->assertSame([[1, 7]], self::leads($this->finder()->groups($this->user(), '')));
	}

	// spec: DUPLICATES-002.11
	public function testAnIntegerSubSecondCountsAndAnotherTypeLeavesTheCheckOpen(): void {
		$this->photo(1, 501, 'a.jpg', visual: self::HASH);
		$this->photo(5, 501, 'b.jpg', visual: self::HASH);
		$this->metadata[1] = $this->metadata([CaptureTimes::KEY => 1_700_000_000, 'photos-exif' => ['SubSecTimeOriginal' => 12]]);
		$this->metadata[5] = $this->metadata([CaptureTimes::KEY => 1_700_000_000, 'photos-exif' => ['SubSecTimeOriginal' => '64']]);
		$this->assertSame([], $this->finder()->groups($this->user(), ''));

		$this->metadata[5] = $this->metadata([CaptureTimes::KEY => 1_700_000_000, 'photos-exif' => ['SubSecTimeOriginal' => ['64']]]);
		$this->assertSame([[1, 5]], self::leads($this->finder()->groups($this->user(), '')));
	}

	// spec: DUPLICATES-002.9
	public function testOnlyCopiesAtOrBelowThePathAreGrouped(): void {
		$this->photo(1, 501, 'a.jpg', sha: self::SHA);
		$this->photo(5, 502, 'a.jpg', sha: self::SHA);
		$this->photo(6, 502, 'c.jpg', sha: self::SHA);

		$this->assertSame([[1, 5, 6]], self::leads($this->finder()->groups($this->user(), '/Photos')));
		$this->assertSame([[5, 6]], self::leads($this->finder()->groups($this->user(), '/Photos/Backup/')));
		$this->assertSame([], $this->finder()->groups($this->user(), '/Photos/2026'));
		$this->assertSame([], $this->finder()->groups($this->user(), '/Photos/20'));
	}

	// spec: DUPLICATES-002.9
	public function testWithoutLibraryRootsThereIsNoGroup(): void {
		$this->photo(1, 501, 'a.jpg', sha: self::SHA);
		$this->photo(5, 502, 'a.jpg', sha: self::SHA);
		$this->roots = [];

		$this->assertSame([], $this->finder()->groups($this->user(), ''));
	}

	public function testARootThatVanishedIsLeftOut(): void {
		$this->photo(1, 501, 'a.jpg', sha: self::SHA);
		$this->photo(5, 502, 'a.jpg', sha: self::SHA);
		$this->roots = ['/Gone', '/Photos'];

		$this->assertSame([[1, 5]], self::leads($this->finder()->groups($this->user(), '')));
	}
}
