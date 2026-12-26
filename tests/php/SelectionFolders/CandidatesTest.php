<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\SelectionFolders\Candidates;
use OCA\Honeycomb\Service\Files\LibraryRoot;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Tests\Service\FakeLibraryFiles;
use OCP\Config\IUserConfig;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\Mount\IMountPoint;
use OCP\IUser;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class CandidatesTest extends TestCase {
	private const int FOLDER = 100;

	private FakeLibraryFiles $files;

	#[\Override]
	protected function setUp(): void {
		$this->files = new FakeLibraryFiles();
		$this->files->folders = [new LibraryFolder(self::FOLDER, '', 'etag', 31)];
	}

	// spec: SELFOLDERS-001.2
	public function testACandidateCountsImagesOnly(): void {
		$this->files->photos = [self::photo(1, 'a.jpg'), self::photo(2, 'b.jpg'), self::photo(3, 'clip.mp4')];
		$this->files->hashable = [self::hashable(1, 'a.jpg'), self::hashable(2, 'b.jpg')];

		$this->assertSame(2, $this->entry()['photos']);
		$this->assertSame([[self::FOLDER]], $this->files->hashCalls);
		$this->assertSame([], $this->files->photoCalls);
	}

	// spec: SELFOLDERS-001.2
	public function testAVideoOnlyCandidateCountsZero(): void {
		$this->files->photos = [self::photo(3, 'clip.mp4')];

		$this->assertSame(0, $this->entry()['photos']);
		$this->assertSame([[self::FOLDER]], $this->files->hashCalls);
		$this->assertSame([], $this->files->photoCalls);
	}

	// spec: SELFOLDERS-002.31
	public function testThePathsOfTheCandidatesAreListedInPathOrderWithoutCountingPhotos(): void {
		$this->files->folders = [new LibraryFolder(1, '', 'e', 31), new LibraryFolder(2, '/2020/Selektion', 'e', 31), new LibraryFolder(3, '/2019/Auswahl', 'e', 31), new LibraryFolder(4, '/2019/Day 1', 'e', 31)];
		[$candidates, $user] = $this->candidates();

		$this->assertSame([3 => '/2019/Auswahl', 2 => '/2020/Selektion'], $candidates->paths($user));
		$this->assertSame([], $this->files->hashCalls);
	}

	/** @return array{folderId: int, path: string, name: string, photos: int, kind: ?string} */
	private function entry(): array {
		[$candidates, $user] = $this->candidates();
		return $candidates->folder($user, 'selektion-trip');
	}

	/** @return array{Candidates, IUser} */
	private function candidates(): array {
		$folder = $this->createStub(Folder::class);
		$folder->method('getId')->willReturn(self::FOLDER);
		$folder->method('getPath')->willReturn('/anna/files/selektion-trip');
		$folder->method('isReadable')->willReturn(true);
		$mount = $this->createStub(IMountPoint::class);
		$mount->method('getMountType')->willReturn('');
		$folder->method('getMountPoint')->willReturn($mount);
		$home = $this->createStub(Folder::class);
		$home->method('get')->willReturn($folder);
		$home->method('getRelativePath')->willReturn('/selektion-trip');
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturn($home);
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('anna');
		$resolver = new UserFolderResolver($root);
		$candidates = new Candidates($resolver, new LibraryRoot($resolver), $this->files, new SettingsService($this->createStub(IUserConfig::class)), $this->createStub(LoggerInterface::class));
		return [$candidates, $user];
	}

	/** @return array{fileId: int, parent: int, name: string, size: int, mtime: int} */
	private static function photo(int $fileId, string $name): array {
		return ['fileId' => $fileId, 'parent' => self::FOLDER, 'name' => $name, 'size' => 1, 'mtime' => 1];
	}

	/** @return array{fileId: int, parent: int, name: string, size: int, etag: string} */
	private static function hashable(int $fileId, string $name): array {
		return ['fileId' => $fileId, 'parent' => self::FOLDER, 'name' => $name, 'size' => 1, 'etag' => 'e'];
	}
}
