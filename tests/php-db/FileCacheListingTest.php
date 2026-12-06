<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Db\FileCacheListing;
use OCA\Honeycomb\Domain\ListedFile;
use OCA\Honeycomb\Domain\Store\ListedFiles;
use OCA\Honeycomb\Tests\Service\NodeListedFiles;
use OCP\Constants;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IMimeTypeLoader;
use OCP\Files\IRootFolder;
use OCP\Files\Mount\IMountManager;
use OCP\Files\Node;
use OCP\IConfig;
use OCP\IUserManager;
use OCP\Server;
use OCP\Share\IManager as IShareManager;
use OCP\Share\IShare;

/** The listed files of a folder read from Nextcloud's file cache, against the node API they replace (ADR 0083). */
final class FileCacheListingTest extends DbTestCase {
	private const string USER = 'honeycomb-listing';
	private const string PASSWORD = 'honeycomb-listing-Passw0rd-long!';

	private static int $tests = 0;

	private IUserManager $users;

	/** The user and the sharing user of this test, new per test: a user's mounts are set up once per process. */
	private string $uid;
	private string $otherUid;

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->users = Server::get(IUserManager::class);
		$this->uid = self::USER . '-' . ++self::$tests;
		$this->otherUid = $this->uid . '-other';
		foreach ([$this->uid, $this->otherUid] as $uid) {
			$this->users->get($uid)?->delete();
			$this->users->createUser($uid, self::PASSWORD);
		}
	}

	#[\Override]
	protected function tearDown(): void {
		foreach ([$this->uid, $this->otherUid] as $uid) {
			$this->users->get($uid)?->delete();
		}
		parent::tearDown();
	}

	private function reader(): FileCacheListing {
		return new FileCacheListing($this->db, Server::get(IMimeTypeLoader::class), Server::get(IMountManager::class), Server::get(IShareManager::class));
	}

	private function home(string $uid): Folder {
		return Server::get(IRootFolder::class)->getUserFolder($uid);
	}

	/**
	 * Creates the files at `$paths` in the user's files, with their folders.
	 * @param list<string> $paths
	 */
	private function files(string $uid, array $paths): Folder {
		$home = $this->home($uid);
		foreach ($paths as $path) {
			$this->folderAt($home, dirname($path))->newFile(basename($path), 'x');
		}
		return $home;
	}

	private function folderAt(Folder $home, string $path): Folder {
		$folder = $home;
		foreach (array_filter(explode('/', $path), static fn (string $name): bool => $name !== '' && $name !== '.') as $name) {
			$next = $folder->nodeExists($name) ? $folder->get($name) : $folder->newFolder($name);
			assert($next instanceof Folder);
			$folder = $next;
		}
		return $folder;
	}

	/**
	 * Creates `$count` empty JPEGs in each of `$folders` below `$parent` straight on disk and scans them in, faster than one node each.
	 * @param list<string> $folders
	 */
	private function bulk(Folder $parent, array $folders, int $count): void {
		foreach ($folders as $name) {
			$folder = $this->folderAt($parent, $name);
			$local = (string)$folder->getStorage()->getLocalFile($folder->getInternalPath());
			for ($n = 0; $n < $count; $n++) {
				touch(sprintf('%s/IMG_%04d.jpg', $local, $n));
			}
		}
		$parent->getStorage()->getScanner()->scan($parent->getInternalPath());
	}

	/**
	 * Shares the other user's `$node` with the user at `$permissions` and moves its mount to `$target` in the user's files.
	 * @param int<0, 31> $permissions
	 * @psalm-suppress UndefinedClass the server's own class, which the OCP stubs leave out
	 */
	private function share(Node $node, int $permissions, string $target): void {
		$shares = Server::get(IShareManager::class);
		$share = $shares->newShare();
		$share->setNode($node)->setShareType(IShare::TYPE_USER)->setSharedWith($this->uid)
			->setSharedBy($this->otherUid)->setShareOwner($this->otherUid)->setPermissions($permissions);
		$shares->createShare($share);
		// The user's mounts were set up before the share existed.
		\OC_Util::tearDownFS();
		\OC_Util::setupFS($this->uid);
		$home = $this->home($this->uid);
		$home->get($node->getName())->move($home->getPath() . $target);
	}

	/**
	 * Every page `$reader` answers for the folder at `$path`.
	 * @param list<string> $excluded
	 * @return list<list<ListedFile>>
	 */
	private function pages(string $path, bool $subfolders = true, array $excluded = [], ?ListedFiles $reader = null): array {
		$home = $this->home($this->uid);
		$folder = $path === '' ? $home : $home->get($path);
		assert($folder instanceof Folder);
		$pages = [];
		foreach (($reader ?? $this->reader())->pages($home, $folder, $subfolders, $excluded) as $page) {
			$pages[] = $page;
		}
		return $pages;
	}

	/**
	 * The listed files of the folder at `$path`, by file id.
	 * @param list<string> $excluded
	 * @return list<ListedFile>
	 */
	private function listed(string $path, bool $subfolders = true, array $excluded = [], ?ListedFiles $reader = null): array {
		$files = array_merge(...$this->pages($path, $subfolders, $excluded, $reader));
		usort($files, static fn (ListedFile $a, ListedFile $b): int => $a->fileId <=> $b->fileId);
		return $files;
	}

	/**
	 * The sorted paths of the listed files of the folder at `$path`.
	 * @param list<string> $excluded
	 * @return list<string>
	 */
	private function paths(string $path, bool $subfolders = true, array $excluded = []): array {
		$paths = array_map(static fn (ListedFile $file): string => $file->path, $this->listed($path, $subfolders, $excluded));
		sort($paths);
		return $paths;
	}

	/**
	 * The listed files by path.
	 * @param list<ListedFile> $files
	 * @return array<string, ListedFile>
	 */
	private static function byPath(array $files): array {
		return array_combine(array_map(static fn (ListedFile $file): string => $file->path, $files), $files);
	}

	// spec: LISTING-001.4, LISTING-001.5, LISTING-001.13
	public function testListsThePhotosAndSidecarsOfEveryFolderBelowButHiddenOnes(): void {
		$this->files($this->uid, [
			'Photos/a.jpg', 'Photos/b.CR3', 'Photos/b.xmp', 'Photos/notes.txt', 'Photos/clip.mp4', 'Photos/.c.jpg',
			'Photos/.thumbnails/d.jpg', 'Photos/2024/.e.jpg', 'Photos/2024/e.jpg', 'Photos/2024/Trip/f.png', 'Other/g.jpg',
		]);

		$this->assertSame(['/Photos/2024/Trip/f.png', '/Photos/2024/e.jpg', '/Photos/a.jpg', '/Photos/b.CR3', '/Photos/b.xmp'], $this->paths('Photos'));
		$this->assertSame(['/Photos/a.jpg', '/Photos/b.CR3', '/Photos/b.xmp'], $this->paths('Photos', false));
	}

	// spec: LISTING-001.5
	public function testListsAHiddenFolderPickedOnPurpose(): void {
		$this->files($this->uid, ['.private/a.jpg', '.private/Day/b.jpg']);

		$this->assertSame(['/.private/Day/b.jpg', '/.private/a.jpg'], $this->paths('.private'));
	}

	// spec: LISTING-001.2
	public function testCarriesTheFileCacheFactsOfEachFile(): void {
		$home = $this->files($this->uid, ['Photos/a.jpg']);
		$node = $home->get('Photos/a.jpg');
		assert($node instanceof File);

		$this->assertEquals(
			[new ListedFile($node->getId(), '/Photos/a.jpg', (int)$node->getSize(), $node->getMTime(), $node->getEtag(), 'image/jpeg', Constants::PERMISSION_ALL, true)],
			$this->listed('Photos'),
		);
	}

	// spec: LISTING-001.16
	public function testLeavesOutTheExcludedFoldersButNotTheirNamesakes(): void {
		$this->files($this->uid, ['Photos/Raw/a.jpg', 'Photos/Raw/Best/b.jpg', 'Photos/Raws/c.jpg', 'Photos/Raw_/d.jpg', 'Photos/e.jpg']);

		$this->assertSame(['/Photos/Raw_/d.jpg', '/Photos/Raws/c.jpg', '/Photos/e.jpg'], $this->paths('Photos', true, ['/Photos/Raw', '/Other']));
	}

	// spec: LISTING-001.4
	public function testListsNoSiblingThatSharesThePrefixOrMatchesItAsAPattern(): void {
		$this->files($this->uid, ['Day/a.jpg', 'Day 2/b.jpg', 'Day_1/c.jpg', 'DayA1/d.jpg', '100%/e.jpg', '1000/f.jpg']);

		$this->assertSame(['/Day/a.jpg'], $this->paths('Day'));
		$this->assertSame(['/Day_1/c.jpg'], $this->paths('Day_1'));
		$this->assertSame(['/100%/e.jpg'], $this->paths('100%'));
	}

	// spec: LISTING-001.4
	public function testListsOnlyTheFilesOfTheFoldersOwnStorage(): void {
		$this->files($this->otherUid, ['Photos/a.jpg', 'Photos/Day/b.jpg']);
		$this->files($this->uid, ['Photos/c.jpg']);

		$this->assertSame(['/Photos/c.jpg'], $this->paths('Photos'));
	}

	// spec: LISTING-001.4, LISTING-001.14
	public function testListsAReadOnlyShareInsideTheTreeWithItsPermissions(): void {
		$this->files($this->uid, ['Photos/a.jpg']);
		$theirs = $this->files($this->otherUid, ['Shoot/x.jpg', 'Shoot/Day/y.jpg', 'Shoot/.hidden/z.jpg']);
		$this->share($theirs->get('Shoot'), Constants::PERMISSION_READ, '/Photos/Shoot');

		$listed = self::byPath($this->listed('Photos'));

		$this->assertSame(['/Photos/Shoot/Day/y.jpg', '/Photos/Shoot/x.jpg', '/Photos/a.jpg'], $this->paths('Photos'));
		$this->assertSame(Constants::PERMISSION_READ, $listed['/Photos/Shoot/Day/y.jpg']->folderPermissions);
		$this->assertSame([true, false, false], [$listed['/Photos/a.jpg']->own, $listed['/Photos/Shoot/x.jpg']->own, $listed['/Photos/Shoot/Day/y.jpg']->own]);
		$this->assertSame(['/Photos/Shoot/Day/y.jpg', '/Photos/Shoot/x.jpg'], $this->paths('Photos/Shoot'));
	}

	// spec: LISTING-001.16
	public function testLeavesOutAShareMountedAtAnExcludedFolder(): void {
		$this->files($this->uid, ['Photos/a.jpg']);
		$theirs = $this->files($this->otherUid, ['Shoot/x.jpg']);
		$this->share($theirs->get('Shoot'), Constants::PERMISSION_READ, '/Photos/Shoot');

		$this->assertSame(['/Photos/a.jpg'], $this->paths('Photos', true, ['/Photos/Shoot']));
	}

	// spec: LISTING-001.4
	public function testPagesOverEveryFileOnceWithoutAGapOrADuplicate(): void {
		$home = $this->home($this->uid);
		$photos = $this->folderAt($home, 'Photos');
		$this->bulk($photos, ['A', 'B', 'C', 'D', 'E'], 500);
		$this->bulk($photos, ['.hidden', 'Old'], 300);
		$expected = [];
		foreach (['A', 'B', 'C', 'D', 'E'] as $name) {
			foreach ($this->folderAt($photos, $name)->getDirectoryListing() as $node) {
				$expected[] = $node->getId();
			}
		}
		sort($expected);

		$pages = $this->pages('Photos', true, ['/Photos/Old']);

		$this->assertGreaterThanOrEqual(3, count($pages));
		foreach ($pages as $page) {
			$this->assertLessThanOrEqual(FileCacheListing::PAGE, count($page));
		}
		$ids = array_map(static fn (ListedFile $file): int => $file->fileId, array_merge(...$pages));
		$this->assertCount(2_500, $ids);
		$this->assertSame($expected, $ids);
	}

	// spec: LISTING-001.4
	public function testLeavesOutAFileTheScannerHasNotFinished(): void {
		$home = $this->files($this->uid, ['Photos/a.jpg', 'Photos/b.jpg']);
		$partial = $home->get('Photos/b.jpg');
		$partial->getStorage()->getCache()->update($partial->getId(), ['size' => -1]);

		$this->assertSame(['/Photos/a.jpg'], $this->paths('Photos'));
	}

	// spec: LISTING-001.22
	public function testAPageCostsThePageNotTheFolderSet(): void {
		$home = $this->home($this->uid);
		$this->bulk($this->folderAt($home, 'Flat'), ['One'], 2_500);
		$this->bulk($this->folderAt($home, 'Deep'), array_map(static fn (int $n): string => sprintf('%03d', $n), range(1, 250)), 10);
		$counter = new QueryCounter(Server::get(IConfig::class));
		$this->pages('Flat');

		[$flat, $flatQueries] = $counter->count(fn (): array => $this->pages('Flat'));
		[$deep, $deepQueries] = $counter->count(fn (): array => $this->pages('Deep'));

		$this->assertSame($flatQueries, $deepQueries);
		$this->assertLessThanOrEqual(6, $deepQueries);
		foreach ([$flat, $deep] as $pages) {
			$this->assertSame([1_000, 1_000, 500], array_map('count', $pages));
		}
	}

	/** @return list<array{string, bool, list<string>}> the folder, `subfolders` and `excluded` of each listing the oracle checks */
	private static function listings(): array {
		return [
			['Photos', true, ['/Photos/Old']],
			['Photos', false, []],
			['Photos/Shoot', true, []],
			['', true, []],
		];
	}

	// spec: LISTING-001.4, LISTING-001.14, LISTING-001.19
	public function testListsWhatTheNodeApiLists(): void {
		$this->files($this->uid, [
			'Photos/a.jpg', 'Photos/a.cr2', 'Photos/a.xmp', 'Photos/notes.txt', 'Photos/.hidden/h.jpg',
			'Photos/2024/b.jpg', 'Photos/2024/Trip/c.png', 'Photos/Old/d.jpg', 'Loose.jpg',
		]);
		$theirs = $this->files($this->otherUid, ['Shoot/x.jpg', 'Shoot/Day/y.jpg', 'Team/t.jpg', 'Team/Sub/u.CR3', 'single.jpg']);
		$this->share($theirs->get('Shoot'), Constants::PERMISSION_READ, '/Photos/Shoot');
		$this->share($theirs->get('Team'), Constants::PERMISSION_READ | Constants::PERMISSION_UPDATE | Constants::PERMISSION_CREATE, '/Photos/2024/Team');
		$this->share($theirs->get('single.jpg'), Constants::PERMISSION_READ, '/Photos/single.jpg');

		foreach (self::listings() as [$path, $subfolders, $excluded]) {
			$this->assertEquals($this->listed($path, $subfolders, $excluded, new NodeListedFiles()), $this->listed($path, $subfolders, $excluded), "$path, subfolders " . var_export($subfolders, true));
		}
	}
}
