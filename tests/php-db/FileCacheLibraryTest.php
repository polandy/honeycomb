<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Db\FileCacheLibrary;
use OCA\Honeycomb\Db\FlagMapper;
use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\Domain\SeriesStatus;
use OCP\Constants;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\Files\Folder;
use OCP\Files\IMimeTypeLoader;
use OCP\Files\IRootFolder;
use OCP\IUserManager;
use OCP\Server;
use PHPUnit\Framework\Attributes\Group;

/** The library reads from Nextcloud's file cache; the `canary` group runs these raw queries on every Nextcloud image CI covers (ADR 0049). */
#[Group('canary')]
final class FileCacheLibraryTest extends DbTestCase {
	use AclFolder;

	private const string USER = 'honeycomb-library';
	private const string PASSWORD = 'honeycomb-library-Passw0rd-long!';

	private IUserManager $users;
	private Folder $home;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->users = Server::get(IUserManager::class);
		$this->users->get(self::USER)?->delete();
		$this->users->createUser(self::USER, self::PASSWORD);
		$this->home = Server::get(IRootFolder::class)->getUserFolder(self::USER);
	}

	#[\Override]
	protected function tearDown(): void {
		$this->users->get(self::USER)?->delete();
		parent::tearDown();
	}

	private function library(): FileCacheLibrary {
		return new FileCacheLibrary($this->db, Server::get(IMimeTypeLoader::class));
	}

	/**
	 * Creates the files at `$paths` with their folders and answers their file ids by path.
	 * @param list<string> $paths
	 * @return array<string, int>
	 */
	private function files(array $paths): array {
		$ids = [];
		foreach ($paths as $path) {
			$ids[$path] = $this->folderAt(dirname($path))->newFile(basename($path), str_repeat('x', strlen($path)))->getId();
		}
		return $ids;
	}

	private function folderAt(string $path): Folder {
		$folder = $this->home;
		foreach (array_filter(explode('/', $path), static fn (string $name): bool => $name !== '' && $name !== '.') as $name) {
			$next = $folder->nodeExists($name) ? $folder->get($name) : $folder->newFolder($name);
			assert($next instanceof Folder);
			$folder = $next;
		}
		return $folder;
	}

	private function series(string $userId, SeriesStatus $status, int ...$fileIds): void {
		$series = $this->db->getQueryBuilder();
		$series->insert('honeycomb_series')->values(['user_id' => $series->createNamedParameter($userId), 'status' => $series->createNamedParameter($status->value)])->executeStatement();
		$seriesId = $series->getLastInsertId();
		foreach ($fileIds as $fileId) {
			$member = $this->db->getQueryBuilder();
			$member->insert('honeycomb_series_files')->values([
				'user_id' => $member->createNamedParameter($userId),
				'file_id' => $member->createNamedParameter($fileId, IQueryBuilder::PARAM_INT),
				'series_id' => $member->createNamedParameter($seriesId, IQueryBuilder::PARAM_INT),
			])->executeStatement();
		}
	}

	// spec: FOLDERS-005.1, FOLDERS-005.12
	public function testListsTheRootAndItsFoldersWithoutHiddenOnesInPathOrder(): void {
		$this->files(['Photos/a.jpg', 'Photos/2024/Trip/b.jpg', 'Photos/2023/c.jpg', 'Photos/.hidden/d.jpg', 'Photos/.hidden/Below/e.jpg', 'Other/f.jpg']);
		$root = $this->folderAt('Photos');

		$folders = $this->library()->folders($root);

		$this->assertSame(['', '/2023', '/2024', '/2024/Trip'], array_map(static fn (LibraryFolder $folder): string => $folder->path, $folders));
		$this->assertEquals(new LibraryFolder($root->getId(), '', $root->getEtag(), $root->getPermissions()), $folders[0]);
		$this->assertSame($this->folderAt('Photos/2024/Trip')->getEtag(), $folders[3]->etag);
	}

	// spec: DUPLICATES-006.14
	public function testEveryPhotoBelowCountsHiddenAndDeniedOnesOfThisFolderOnly(): void {
		$ids = $this->files(['My_Photos/a.jpg', 'My_Photos/.b.jpg', 'My_Photos/.sub/c.jpg', 'My_Photos/secret/d.jpg', 'My_Photos/clip.mp4', 'My_Photos/a.jpg.xmp', 'my_photos/e.jpg', 'My_Photos 2/f.jpg', 'MyXPhotos/g.jpg']);
		$root = $this->behindAcl($this->folderAt('My_Photos'), ['secret' => 0]);

		$found = $this->library()->everyPhotoBelow($root);
		sort($found);

		$expected = [$ids['My_Photos/a.jpg'], $ids['My_Photos/.b.jpg'], $ids['My_Photos/.sub/c.jpg'], $ids['My_Photos/secret/d.jpg']];
		sort($expected);
		$this->assertSame($expected, $found);
	}

	// spec: FOLDERS-005.12
	public function testListsNoHiddenFolderBelowARootNamedWithAWildcard(): void {
		$this->files(['My_Photos/a.jpg', 'My_Photos/.dtrash/x.jpg', 'My_Photos/.dtrash/Sub/y.jpg', 'My_Photos/2024/b.jpg', 'My_Photos/2024/.thumbs/z.jpg', '100%/c.jpg', '100%/.dtrash/x.jpg']);

		$paths = fn (string $root): array => array_map(static fn (LibraryFolder $folder): string => $folder->path, $this->library()->folders($this->folderAt($root)));

		$this->assertSame(['', '/2024'], $paths('My_Photos'));
		$this->assertSame([''], $paths('100%'));
	}

	// spec: SELFOLDERS-001.15, FOLDERS-005.12
	public function testLeavesOutAFolderAdvancedPermissionsDenyWithEverythingBelow(): void {
		$this->files(['Team/a.jpg', 'Team/open/b.jpg', 'Team/secret/c.jpg', 'Team/secret/inner/d.jpg', 'Team/secretary/e.jpg']);

		$folders = $this->library()->folders($this->behindAcl($this->folderAt('Team'), ['secret' => 0, 'open' => Constants::PERMISSION_READ]));

		$this->assertSame(['' => Constants::PERMISSION_ALL, '/open' => Constants::PERMISSION_READ, '/secretary' => Constants::PERMISSION_ALL], array_column(array_map(static fn (LibraryFolder $folder): array => [$folder->path, $folder->permissions], $folders), 1, 0));
	}

	// spec: SELFOLDERS-001.15, FOLDERS-005.12
	public function testListsNothingOfARootAdvancedPermissionsDeny(): void {
		$this->files(['Team/a.jpg', 'Team/open/b.jpg']);

		$this->assertSame([], $this->library()->folders($this->behindAcl($this->folderAt('Team'), ['' => 0])));
	}

	// spec: FOLDERS-005.1
	public function testAnswersTheOwnPhotoFilesOfTheFoldersGiven(): void {
		$ids = $this->files(['Photos/a.jpg', 'Photos/a.CR3', 'Photos/notes.txt', 'Photos/.b.jpg', 'Photos/c.xmp', 'Photos/2024/d.png', 'Other/e.jpg']);
		$photos = $this->folderAt('Photos');

		$files = $this->library()->photoFiles([$photos->getId()]);

		usort($files, static fn (array $a, array $b): int => $a['fileId'] <=> $b['fileId']);
		$this->assertSame([$ids['Photos/a.jpg'], $ids['Photos/a.CR3']], array_column($files, 'fileId'));
		$this->assertSame(['fileId' => $ids['Photos/a.jpg'], 'parent' => $photos->getId(), 'name' => 'a.jpg', 'size' => strlen('Photos/a.jpg')], array_diff_key($files[0], ['mtime' => true]));
	}

	// spec: FOLDERS-005.1, LISTING-001.26
	public function testAVideoIsAPhotoFileButNeverHashed(): void {
		$ids = $this->files(['Phone/a.jpg', 'Phone/clip.mp4', 'Phone/song.mp3']);
		$folder = $this->folderAt('Phone')->getId();

		$this->assertEqualsCanonicalizing([$ids['Phone/a.jpg'], $ids['Phone/clip.mp4']], array_column($this->library()->photoFiles([$folder]), 'fileId'));
		$this->assertSame([$ids['Phone/a.jpg']], array_column($this->library()->hashFiles([$folder]), 'fileId'));
	}

	// spec: DUPLICATES-001.2
	public function testAnswersThePhotoFilesToHashWithTheirSizeAndEtag(): void {
		$ids = $this->files(['Photos/a.jpg', 'Photos/a.CR3', 'Photos/notes.txt', 'Photos/.b.jpg', 'Photos/c.xmp', 'Other/e.jpg']);
		$photos = $this->folderAt('Photos');

		$files = $this->library()->hashFiles([$photos->getId()]);
		usort($files, static fn (array $a, array $b): int => $a['fileId'] <=> $b['fileId']);

		$this->assertSame([
			['fileId' => $ids['Photos/a.jpg'], 'parent' => $photos->getId(), 'name' => 'a.jpg', 'size' => strlen('Photos/a.jpg'), 'etag' => $photos->get('a.jpg')->getEtag()],
			['fileId' => $ids['Photos/a.CR3'], 'parent' => $photos->getId(), 'name' => 'a.CR3', 'size' => strlen('Photos/a.CR3'), 'etag' => $photos->get('a.CR3')->getEtag()],
		], $files);
	}

	// spec: SELFOLDERS-002.45
	public function testCountsThePhotosAndSidecarsOfEachFolder(): void {
		$this->files(['Photos/a.jpg', 'Photos/a.CR3', 'Photos/a.jpg.xmp', 'Photos/b.XMP', 'Photos/clip.mp4', 'Photos/notes.txt', 'Photos/.c.jpg', 'Photos/.d.xmp', 'Photos/Day/e.jpg', 'Empty/notes.txt', 'Other/f.jpg']);
		[$photos, $day, $empty] = [$this->folderAt('Photos')->getId(), $this->folderAt('Photos/Day')->getId(), $this->folderAt('Empty')->getId()];

		$counts = $this->library()->fileCounts([$photos, $day, $empty]);
		ksort($counts);
		$expected = [$photos => 4, $day => 1];
		ksort($expected);
		$this->assertSame($expected, $counts);
	}

	// spec: DUPLICATES-002.10
	public function testAnswersTheSidecarsOfTheFoldersWithTheirSizeAndEtag(): void {
		$ids = $this->files(['Photos/a.jpg', 'Photos/a.jpg.xmp', 'Photos/b.XMP', 'Photos/.c.xmp', 'Photos/notes.txt', 'Other/d.xmp']);
		$photos = $this->folderAt('Photos');

		$files = $this->library()->sidecarFiles([$photos->getId()]);
		usort($files, static fn (array $a, array $b): int => $a['fileId'] <=> $b['fileId']);

		$this->assertSame([
			['fileId' => $ids['Photos/a.jpg.xmp'], 'parent' => $photos->getId(), 'name' => 'a.jpg.xmp', 'size' => strlen('Photos/a.jpg.xmp'), 'etag' => $photos->get('a.jpg.xmp')->getEtag()],
			['fileId' => $ids['Photos/b.XMP'], 'parent' => $photos->getId(), 'name' => 'b.XMP', 'size' => strlen('Photos/b.XMP'), 'etag' => $photos->get('b.XMP')->getEtag()],
		], $files);
	}

	// spec: FOLDERS-005.9
	public function testAnswersTheFlagAndDoneSeriesRowsOfTheUser(): void {
		$ids = $this->files(['Photos/a.jpg', 'Photos/a.nef', 'Photos/b.jpg', 'Photos/c.jpg', 'Photos/d.jpg', 'Photos/e.jpg', 'Photos/2024/f.jpg']);
		(new FlagMapper($this->db))->save([
			new FileFlag($ids['Photos/a.jpg'], Flag::Picked, false, 20),
			new FileFlag($ids['Photos/a.nef'], Flag::Rejected, false, 10),
			new FileFlag($ids['Photos/2024/f.jpg'], Flag::Picked, false, 5),
		]);
		$this->series(self::USER, SeriesStatus::Done, $ids['Photos/b.jpg'], $ids['Photos/a.jpg']);
		$this->series(self::USER, SeriesStatus::Open, $ids['Photos/c.jpg']);
		$this->series('someone-else', SeriesStatus::Done, $ids['Photos/d.jpg']);
		$photos = $this->folderAt('Photos')->getId();

		$rows = $this->library()->decisionRows(self::USER, [$photos]);

		usort($rows, static fn (array $a, array $b): int => strcmp($a['name'], $b['name']));
		$this->assertSame([
			['parent' => $photos, 'name' => 'a.jpg', 'flag' => 'picked', 'updatedAt' => 20, 'doneSeries' => true],
			['parent' => $photos, 'name' => 'a.nef', 'flag' => 'rejected', 'updatedAt' => 10, 'doneSeries' => false],
			['parent' => $photos, 'name' => 'b.jpg', 'flag' => null, 'updatedAt' => null, 'doneSeries' => true],
		], $rows);
	}

	// spec: DELETE-005.4
	public function testAnswersOnlyTheFoldersGivenThatHoldARejectedFile(): void {
		$ids = $this->files(['Photos/a.jpg', 'Photos/b.jpg', 'Photos/Trip/c.jpg', 'Photos/Trip/d.jpg', 'Photos/Day/e.jpg', 'Photos/Empty/f.txt', 'Other/g.jpg']);
		(new FlagMapper($this->db))->save([
			new FileFlag($ids['Photos/a.jpg'], Flag::Rejected, false, 10),
			new FileFlag($ids['Photos/b.jpg'], Flag::Rejected, false, 10),
			new FileFlag($ids['Photos/Trip/c.jpg'], Flag::Picked, false, 10),
			new FileFlag($ids['Photos/Trip/d.jpg'], Flag::Rejected, false, 10),
			new FileFlag($ids['Photos/Day/e.jpg'], Flag::Picked, false, 10),
			new FileFlag($ids['Other/g.jpg'], Flag::Rejected, false, 10),
		]);
		$folders = array_map(fn (string $path): int => $this->folderAt($path)->getId(), ['Photos', 'Photos/Trip', 'Photos/Day', 'Photos/Empty']);

		$rejected = $this->library()->rejectedFolders($folders);

		sort($rejected);
		$this->assertSame([$folders[0], $folders[1]], $rejected);
		$this->assertSame([], $this->library()->rejectedFolders([]));
	}
}
