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
use OCA\Honeycomb\Service\Trash\RejectsListing;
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

final class RejectsListingTest extends TestCase {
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

	// spec: DELETE-005.4
	public function testListsOnlyTheRejectedPicturesOfTheFolderWithTheirSidecars(): void {
		$this->tripLibrary();

		$listing = $this->service()->list($this->user(), '/Photos', '/Photos/Trip', false);

		$this->assertSame([
			'folders' => [[
				'fileId' => 11,
				'path' => '/Photos/Trip',
				'done' => false,
				'shared' => false,
				'writable' => true,
				'pictures' => [[
					'members' => [self::wire(101, 'IMG_1.CR2'), self::wire(102, 'IMG_1.JPG')],
					'sidecars' => [self::wire(103, 'IMG_1.CR2.xmp')],
					'keepRaw' => false,
				]],
			]],
			'truncated' => false,
		], $listing);
	}

	// spec: DELETE-005.4
	public function testSaysKeepRawWhenAnyMemberOfThePictureIsMarked(): void {
		$this->tripLibrary();
		$this->flags->rows[101] = new FileFlag(101, Flag::Rejected, true, 1_700_000_000);

		$folders = $this->service()->list($this->user(), '/Photos', '', true)['folders'];

		$this->assertSame([[true], [false]], array_map(static fn (array $folder): array => array_column($folder['pictures'], 'keepRaw'), $folders));
	}

	// spec: DELETE-005.4
	public function testSubfoldersAndTheWholeRootAddTheFoldersBelowInPathOrder(): void {
		$this->tripLibrary();
		$service = $this->service();

		$below = $service->list($this->user(), '/Photos', '/Photos/Trip', true);
		$whole = $service->list($this->user(), '/Photos', '', false);

		$this->assertSame(['/Photos/Trip', '/Photos/Trip/Day2'], array_column($below['folders'], 'path'));
		$this->assertSame([[self::wire(201, 'IMG_9.JPG')]], array_column($below['folders'][1]['pictures'], 'members'));
		$this->assertSame(['/Photos/Trip', '/Photos/Trip/Day2'], array_column($whole['folders'], 'path'));
	}

	// spec: DELETE-005.5
	public function testClassifiesSharedReadOnlyAndDoneFolders(): void {
		$this->libraryFolder(10, '/Photos', []);
		$this->libraryFolder(20, '/Photos/Lena', [$this->rejected(1, '/Photos/Lena/A.JPG')]);
		$this->libraryFolder(21, '/Photos/Family', []);
		$this->libraryFolder(22, '/Photos/Family/Kids', [$this->rejected(2, '/Photos/Family/Kids/B.JPG')]);
		$this->libraryFolder(23, '/Photos/Mixed', [$this->rejected(3, '/Photos/Mixed/C.JPG'), $this->rejected(4, '/Photos/Mixed/D.JPG')]);
		$this->libraryFolder(24, '/Photos/Locked', [$this->rejected(5, '/Photos/Locked/E.JPG')], Constants::PERMISSION_READ);
		$this->libraryFolder(25, '/Photos/Finished', [$this->rejected(6, '/Photos/Finished/F.JPG')]);
		$this->libraryFolder(26, '/Photos/Plain', [$this->rejected(7, '/Photos/Plain/G.JPG')]);
		$this->shares = [10 => [20, 21], 23 => [4]];
		$this->done->put(new FolderDone(25, 'alice', 1_700_000_000, 1));

		$folders = $this->service()->list($this->user(), '/Photos', '', true)['folders'];

		$flags = array_map(static fn (array $folder): array => [$folder['path'], $folder['shared'], $folder['writable'], $folder['done']], $folders);
		$this->assertSame([
			['/Photos/Family/Kids', true, true, false],
			['/Photos/Finished', false, true, true],
			['/Photos/Lena', true, true, false],
			['/Photos/Locked', false, false, false],
			['/Photos/Mixed', true, true, false],
			['/Photos/Plain', false, true, false],
		], $flags);
	}

	// spec: DELETE-005.5
	public function testAShareMadeWhileTheFoldersAreReadCounts(): void {
		$this->tripLibrary();
		$this->libraryFolder(14, '/Photos/Zoo', [$this->rejected(401, '/Photos/Zoo/IMG_6.JPG')], onRead: function (): void {
			$this->shares = [10 => [11]];
		});

		$folders = $this->service()->list($this->user(), '/Photos', '', true)['folders'];

		$this->assertSame(['/Photos/Trip' => true, '/Photos/Trip/Day2' => true, '/Photos/Zoo' => false], array_column($folders, 'shared', 'path'));
	}

	// spec: DELETE-005.58
	public function testFailsWhenTheSharesCannotBeRead(): void {
		$this->tripLibrary();
		$this->shareFailure = new \RuntimeException('shares are down');

		$this->expectExceptionObject($this->shareFailure);
		$this->service()->list($this->user(), '/Photos', '', true);
	}

	// spec: DELETE-005.4
	public function testOpensOnlyTheFoldersThatHoldARejectedFile(): void {
		$this->tripLibrary();

		$listing = $this->service()->list($this->user(), '/Photos', '', true);

		$this->assertSame(['/Photos/Trip', '/Photos/Trip/Day2'], array_column($listing['folders'], 'path'));
		$this->assertSame(['/Photos/Trip', '/Photos/Trip/Day2'], $this->opened);
		$this->assertSame([[10, 11, 12, 13]], $this->library->rejectedCalls);
	}

	// spec: DELETE-005.6
	public function testRefusesARootOrFolderOutsideTheUsersOwnFiles(): void {
		$this->tripLibrary();
		$this->folders['/Shared'] = $this->folder('/Shared', mountType: 'shared', fileId: 90);
		$service = $this->service();

		$this->assertSame(Reason::BadPath, ReasonOf::call(fn () => $service->list($this->user(), '/Shared', '', true)));
		$this->assertSame(Reason::BadPath, ReasonOf::call(fn () => $service->list($this->user(), '/Missing', '', true)));
		$this->assertSame(Reason::BadPath, ReasonOf::call(fn () => $service->list($this->user(), '/Photos/Trip', '/Photos', true)));
		$this->assertSame(Reason::BadPath, ReasonOf::call(fn () => $service->list($this->user(), '/Photos', '/PhotosOld', true)));
	}

	// spec: DELETE-005.6
	public function testStopsAtTheCapAndSaysSo(): void {
		$this->tripLibrary();

		$capped = $this->service(cap: 1)->list($this->user(), '/Photos', '', true);
		$exact = $this->service(cap: 2)->list($this->user(), '/Photos', '', true);

		$this->assertSame(['/Photos/Trip'], array_column($capped['folders'], 'path'));
		$this->assertTrue($capped['truncated']);
		$this->assertCount(2, $exact['folders']);
		$this->assertFalse($exact['truncated']);
	}

	// spec: DELETE-005.3
	public function testProtectedOriginalsRefuseTheListing(): void {
		$this->tripLibrary();
		$this->protectOriginals = 'yes';

		$this->expectException(OriginalsProtectedException::class);
		$this->service()->list($this->user(), '/Photos', '', true);
	}

	/** Trip: a rejected pair with sidecar, a pick, an undecided photo, a half rejected pair; Day2: one reject; Other: only undecided. */
	private function tripLibrary(): void {
		$this->libraryFolder(10, '/Photos', []);
		$this->libraryFolder(11, '/Photos/Trip', [
			$this->rejected(101, '/Photos/Trip/IMG_1.CR2', 'image/x-dcraw'),
			$this->rejected(102, '/Photos/Trip/IMG_1.JPG'),
			$this->photo(103, '/Photos/Trip/IMG_1.CR2.xmp', 'application/octet-stream'),
			$this->photo(104, '/Photos/Trip/IMG_2.JPG', flag: Flag::Picked),
			$this->photo(105, '/Photos/Trip/IMG_3.JPG'),
			$this->rejected(106, '/Photos/Trip/IMG_4.CR2', 'image/x-dcraw'),
			$this->photo(107, '/Photos/Trip/IMG_4.JPG', flag: Flag::Picked),
		]);
		$this->libraryFolder(12, '/Photos/Trip/Day2', [$this->rejected(201, '/Photos/Trip/Day2/IMG_9.JPG')]);
		$this->libraryFolder(13, '/Photos/Other', [$this->photo(301, '/Photos/Other/IMG_5.JPG')]);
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
		if (array_filter($files, fn (File $file): bool => ($this->flags->rows[$file->getId()] ?? null)?->flag === Flag::Rejected) !== []) {
			$this->library->rejected[] = $fileId;
		}
		$this->library->folders[] = new LibraryFolder($fileId, $path === '/Photos' ? '' : substr($path, strlen('/Photos')), "etag-$fileId", $permissions);
	}

	private function rejected(int $id, string $path, string $mime = 'image/jpeg'): File {
		return $this->photo($id, $path, $mime, Flag::Rejected);
	}

	private function photo(int $id, string $path, string $mime = 'image/jpeg', ?Flag $flag = null): File {
		if ($flag !== null) {
			$this->flags->rows[$id] = new FileFlag($id, $flag, false, 1_700_000_000);
		}
		return $this->file($id, $path, $mime, $this->lazyParent(dirname($path)));
	}

	/** A proxy for a folder created later, so a file can be made before its folder stub. */
	private function lazyParent(string $path): Folder {
		$folder = $this->createStub(Folder::class);
		$folder->method('getPermissions')->willReturnCallback(fn (): int => $this->folders[$path]->getPermissions());
		return $folder;
	}

	private function service(int $cap = 20_000): RejectsListing {
		$resolver = new UserFolderResolver($this->rootWith($this->folders));
		return new RejectsListing(new LibraryRoot($resolver), $resolver, $this->library, $this->listedFiles(), $this->flags, $this->done, $this->userShares(), $this->originalsGuard(), $cap);
	}

	/** @return array{fileId: int, name: string, size: int, etag: string} */
	private static function wire(int $id, string $name): array {
		return ['fileId' => $id, 'name' => $name, 'size' => 1000 + $id, 'etag' => "etag-$id"];
	}
}
