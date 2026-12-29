<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\FolderDone;
use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Files\LibraryRoot;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCA\Honeycomb\Service\Trash\RawsListing;
use OCA\Honeycomb\Tests\Service\FakeFiles;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeFolderDoneStore;
use OCA\Honeycomb\Tests\Service\FakeLibraryFiles;
use OCA\Honeycomb\Tests\Service\FakeShares;
use OCA\Honeycomb\Tests\Service\ProtectsOriginals;
use OCA\Honeycomb\Tests\Service\ReasonOf;
use OCP\Constants;
use OCP\Files\File;
use OCP\Files\Folder;
use PHPUnit\Framework\TestCase;

final class RawsListingTest extends TestCase {
	use FakeFiles;
	use FakeShares;
	use ProtectsOriginals;

	private FakeLibraryFiles $library;
	private FakeFlagStore $flags;
	private FakeFolderDoneStore $done;
	/** @var array<string, Folder> the folder stubs by path below the user's files */
	private array $folders = [];
	/** @var list<string> the folders whose files the listing read, in order */
	private array $opened = [];

	#[\Override]
	protected function setUp(): void {
		$this->library = new FakeLibraryFiles();
		$this->flags = new FakeFlagStore();
		$this->done = new FakeFolderDoneStore();
	}

	// spec: DELETE-006.4
	public function testListsThePairsOfADoneFolderWithTheirSidecarsAndKeepRaw(): void {
		$this->tripLibrary();

		$listing = $this->service()->list($this->user(), '/Photos', '/Photos/Trip', false);

		$this->assertSame([
			'folders' => [[
				'fileId' => 11,
				'path' => '/Photos/Trip',
				'shared' => false,
				'writable' => true,
				'pictures' => [
					['raw' => self::wire(101, 'IMG_1.CR2'), 'rendered' => self::wire(102, 'IMG_1.JPG'), 'sidecars' => [self::wire(103, 'IMG_1.CR2.xmp')], 'keepRaw' => false, 'flag' => 'picked'],
					['raw' => self::wire(104, 'IMG_2.CR2'), 'rendered' => self::wire(105, 'IMG_2.JPG'), 'sidecars' => [], 'keepRaw' => true, 'flag' => 'picked'],
					['raw' => self::wire(106, 'IMG_3.CR2'), 'rendered' => self::wire(107, 'IMG_3.JPG'), 'sidecars' => [], 'keepRaw' => false, 'flag' => 'unflagged'],
				],
			]],
			'truncated' => false,
		], $listing);
	}

	// spec: DELETE-006.4
	public function testOnlyDoneFoldersWithoutKeptRawsAndWithARawToRemoveAreListed(): void {
		$this->tripLibrary();
		$this->libraryFolder(14, '/Photos/Kept', [$this->raw(401, '/Photos/Kept/K.CR2'), $this->photo(402, '/Photos/Kept/K.JPG')]);
		$this->markDone(14, 1_700_000_500);
		$this->libraryFolder(15, '/Photos/AllKeepRaw', [$this->raw(501, '/Photos/AllKeepRaw/A.CR2', Flag::Picked, true), $this->photo(502, '/Photos/AllKeepRaw/A.JPG', flag: Flag::Picked, keepRaw: true)]);
		$this->markDone(15);

		$listing = $this->service()->list($this->user(), '/Photos', '', true);

		$this->assertSame(['/Photos/Trip'], array_column($listing['folders'], 'path'));
		$this->assertSame(['/Photos/AllKeepRaw', '/Photos/Trip', '/Photos/Trip/Day2'], $this->opened, 'only done folders without kept RAWs are read');
	}

	// spec: DELETE-006.5
	public function testClassifiesSharedAndReadOnlyFolders(): void {
		$this->libraryFolder(10, '/Photos', []);
		$this->libraryFolder(20, '/Photos/Lena', [$this->raw(1, '/Photos/Lena/A.CR2'), $this->photo(2, '/Photos/Lena/A.JPG')]);
		$this->libraryFolder(24, '/Photos/Locked', [$this->raw(5, '/Photos/Locked/E.CR2'), $this->photo(6, '/Photos/Locked/E.JPG')], Constants::PERMISSION_READ);
		$this->shares = [10 => [20]];
		$this->markDone(20);
		$this->markDone(24);

		$folders = $this->service()->list($this->user(), '/Photos', '', true)['folders'];

		$this->assertSame([['/Photos/Lena', true, true], ['/Photos/Locked', false, false]], array_map(static fn (array $folder): array => [$folder['path'], $folder['shared'], $folder['writable']], $folders));
	}

	// spec: DELETE-006.5
	public function testAShareMadeWhileTheFoldersAreReadCounts(): void {
		$this->libraryFolder(10, '/Photos', []);
		$this->libraryFolder(20, '/Photos/Lena', [$this->raw(1, '/Photos/Lena/A.CR2'), $this->photo(2, '/Photos/Lena/A.JPG')]);
		$this->libraryFolder(21, '/Photos/Zoo', [$this->raw(3, '/Photos/Zoo/B.CR2'), $this->photo(4, '/Photos/Zoo/B.JPG')], onRead: function (): void {
			$this->shares = [10 => [20]];
		});
		$this->markDone(20);
		$this->markDone(21);

		$folders = $this->service()->list($this->user(), '/Photos', '', true)['folders'];

		$this->assertSame(['/Photos/Lena' => true, '/Photos/Zoo' => false], array_column($folders, 'shared', 'path'));
	}

	// spec: DELETE-006.5
	public function testFailsWhenTheSharesCannotBeRead(): void {
		$this->tripLibrary();
		$this->shareFailure = new \RuntimeException('shares are down');

		$this->expectExceptionObject($this->shareFailure);
		$this->service()->list($this->user(), '/Photos', '', true);
	}

	// spec: DELETE-006.6
	public function testRefusesAFolderOutsideTheRootAndStopsAtTheCap(): void {
		$this->tripLibrary();
		$service = $this->service(cap: 2);

		$this->assertSame(Reason::BadPath, ReasonOf::call(fn () => $service->list($this->user(), '/Photos', '/PhotosOld', true)));
		$capped = $service->list($this->user(), '/Photos', '', true);
		$this->assertTrue($capped['truncated']);
		$this->assertCount(2, $capped['folders'][0]['pictures']);
	}

	// spec: DELETE-006.3
	public function testProtectedOriginalsRefuseTheListing(): void {
		$this->tripLibrary();
		$this->protectOriginals = 'yes';

		$this->expectException(OriginalsProtectedException::class);
		$this->service()->list($this->user(), '/Photos', '', true);
	}

	/** Trip (done): a picked pair with sidecar, a Keep RAW pair, an undecided pair, a rejected pair, a RAW-only picture and a JPEG-only one; Day2 (done): JPEG only; Other: a pair, not done. */
	private function tripLibrary(): void {
		$this->libraryFolder(10, '/Photos', []);
		$this->libraryFolder(11, '/Photos/Trip', [
			$this->raw(101, '/Photos/Trip/IMG_1.CR2', Flag::Picked),
			$this->photo(102, '/Photos/Trip/IMG_1.JPG', flag: Flag::Picked),
			$this->photo(103, '/Photos/Trip/IMG_1.CR2.xmp', 'application/octet-stream'),
			$this->raw(104, '/Photos/Trip/IMG_2.CR2', Flag::Picked, true),
			$this->photo(105, '/Photos/Trip/IMG_2.JPG', flag: Flag::Picked, keepRaw: true),
			$this->raw(106, '/Photos/Trip/IMG_3.CR2'),
			$this->photo(107, '/Photos/Trip/IMG_3.JPG'),
			$this->raw(108, '/Photos/Trip/IMG_4.CR2', Flag::Rejected),
			$this->photo(109, '/Photos/Trip/IMG_4.JPG', flag: Flag::Rejected),
			$this->raw(110, '/Photos/Trip/IMG_5.CR2'),
			$this->photo(111, '/Photos/Trip/IMG_6.JPG'),
		]);
		$this->libraryFolder(12, '/Photos/Trip/Day2', [$this->photo(201, '/Photos/Trip/Day2/IMG_9.JPG')]);
		$this->libraryFolder(13, '/Photos/Other', [$this->raw(301, '/Photos/Other/IMG_7.CR2'), $this->photo(302, '/Photos/Other/IMG_7.JPG')]);
		$this->markDone(11);
		$this->markDone(12);
	}

	/** @param list<File> $files */
	private function libraryFolder(int $fileId, string $path, array $files, int $permissions = Constants::PERMISSION_ALL, ?\Closure $onRead = null): void {
		$parent = dirname($path);
		$folder = $this->folder($path, permissions: $permissions, fileId: $fileId, parent: fn (): Folder => $this->folders[$parent] ?? $this->folder($parent));
		$folder->method('getDirectoryListing')->willReturnCallback(function () use ($path, $files, $onRead): array {
			$this->opened[] = $path;
			if ($onRead !== null) {
				$onRead();
			}
			return $files;
		});
		$this->folders[$path] = $folder;
		$this->library->folders[] = new LibraryFolder($fileId, $path === '/Photos' ? '' : substr($path, strlen('/Photos')), "etag-$fileId", $permissions);
	}

	private function photo(int $id, string $path, string $mime = 'image/jpeg', ?Flag $flag = null, bool $keepRaw = false): File {
		if ($flag !== null) {
			$this->flags->rows[$id] = new FileFlag($id, $flag, $keepRaw, 1_700_000_000);
		}
		return $this->file($id, $path, $mime, $this->lazyParent(dirname($path)));
	}

	/** A proxy for a folder created later, so a file can be made before its folder stub. */
	private function lazyParent(string $path): Folder {
		$folder = $this->createStub(Folder::class);
		$folder->method('getPermissions')->willReturnCallback(fn (): int => $this->folders[$path]->getPermissions());
		return $folder;
	}

	private function service(int $cap = 20_000): RawsListing {
		$resolver = new UserFolderResolver($this->rootWith($this->folders));
		return new RawsListing(new LibraryRoot($resolver), $resolver, $this->library, $this->listedFiles(), $this->flags, $this->done, $this->userShares(), $this->originalsGuard(), $cap);
	}

	private function raw(int $id, string $path, ?Flag $flag = null, bool $keepRaw = false): File {
		return $this->photo($id, $path, 'image/x-dcraw', $flag, $keepRaw);
	}

	private function markDone(int $fileId, ?int $rawsKeptAt = null): void {
		$this->done->put(new FolderDone($fileId, 'alice', 1_700_000_000, 1, $rawsKeptAt));
	}

	/** @return array{fileId: int, name: string, size: int, etag: string} */
	private static function wire(int $id, string $name): array {
		return ['fileId' => $id, 'name' => $name, 'size' => 1000 + $id, 'etag' => "etag-$id"];
	}
}
