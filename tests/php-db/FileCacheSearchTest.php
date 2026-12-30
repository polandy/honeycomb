<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Db\FileCacheSearch;
use OCA\Honeycomb\Db\FileCacheTree;
use OCA\Honeycomb\Db\FlagMapper;
use OCA\Honeycomb\Domain\SearchFolder;
use OCA\Honeycomb\Domain\SearchRow;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Search\SearchCursors;
use OCA\Honeycomb\Service\Search\SearchScope;
use OCA\Honeycomb\Service\Search\SearchService;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCP\Config\IUserConfig;
use OCP\Constants;
use OCP\Files\Folder;
use OCP\Files\IMimeTypeLoader;
use OCP\Files\IRootFolder;
use OCP\Files\Mount\IMountManager;
use OCP\Files\Storage\IStorage;
use OCP\IConfig;
use OCP\IUserManager;
use OCP\Security\ICrypto;
use OCP\Server;
use OCP\Share\IManager as IShareManager;

/** The folders and rows a search walks, read from Nextcloud's file cache (SEARCH-004, ADR 0083). */
final class FileCacheSearchTest extends DbTestCase {
	use UserFiles;

	private const string USER = 'honeycomb-search';
	private const string PASSWORD = 'honeycomb-search-Passw0rd-long!';

	private static int $tests = 0;

	private IUserManager $users;
	private string $uid;
	private string $otherUid;
	/** @var list<string> the mount points `mount()` added */
	private array $mounted = [];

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
		foreach ($this->mounted as $mountPoint) {
			Server::get(IMountManager::class)->removeMount($mountPoint);
		}
		foreach ([$this->uid, $this->otherUid] as $uid) {
			$this->users->get($uid)?->delete();
		}
		parent::tearDown();
	}

	private function store(): FileCacheSearch {
		return new FileCacheSearch(new FileCacheTree($this->db, Server::get(IMimeTypeLoader::class), Server::get(IMountManager::class), Server::get(IShareManager::class)));
	}

	private function service(): SearchService {
		$settings = new SettingsService(Server::get(IUserConfig::class));
		return new SearchService(new UserFolderResolver(Server::get(IRootFolder::class)), $this->store(), new SearchCursors(Server::get(ICrypto::class)), new SearchScope($settings), $settings, new FlagMapper($this->db));
	}

	/**
	 * Mounts a scanned temporary storage holding `Day/x.jpg` at `$target` in the user's files, as `$wrap` wraps it.
	 * @param callable(IStorage): IStorage $wrap
	 * @psalm-suppress UndefinedClass, MixedMethodCall, InvalidArgument the server's own classes, which the OCP stubs leave out
	 */
	private function mount(string $target, callable $wrap): void {
		$storage = new \OC\Files\Storage\Temporary([]);
		$storage->mkdir('Day');
		$storage->file_put_contents('Day/x.jpg', '');
		$storage->getScanner()->scan('');
		$mountPoint = '/' . $this->uid . '/files' . $target . '/';
		Server::get(IMountManager::class)->addMount(new \OC\Files\Mount\MountPoint($wrap($storage), $mountPoint));
		$this->mounted[] = $mountPoint;
	}

	/**
	 * The reason the store gives for each folder below `/Photos`, null for a readable one.
	 * @return array<string, ?string>
	 */
	private function reasons(): array {
		return array_map(static fn (SearchFolder $folder): ?string => $folder->unreadable, $this->folders('Photos'));
	}

	/**
	 * The folders the store walks below the folder at `$path`, by path in no order.
	 * @return array<string, SearchFolder>
	 */
	private function folders(string $path): array {
		$home = $this->home($this->uid);
		$start = $path === '' ? $home : $home->get($path);
		assert($start instanceof Folder);
		$found = [];
		foreach ($this->store()->folders($home, $start) as $folder) {
			$found[$folder->path] = $folder;
		}
		ksort($found);
		return $found;
	}

	/**
	 * The names of `$rows`, sorted.
	 * @param list<SearchRow> $rows
	 * @return list<string>
	 */
	private static function names(array $rows): array {
		$names = array_map(static fn (SearchRow $row): string => $row->name, $rows);
		sort($names);
		return $names;
	}

	// spec: SEARCH-004.6
	public function testWalksEveryFolderBelowButHiddenOnes(): void {
		$this->files($this->uid, ['Photos/a.jpg', 'Photos/2024/b.jpg', 'Photos/2024/Trip/c.jpg', 'Photos/.thumbs/d.jpg', 'Photos/.thumbs/Sub/e.jpg', 'Other/f.jpg']);

		$folders = $this->folders('Photos');

		$this->assertSame(['/Photos', '/Photos/2024', '/Photos/2024/Trip'], array_keys($folders));
		$this->assertNull($folders['/Photos/2024']->unreadable);
		$this->assertSame($this->home($this->uid)->get('Photos/2024')->getId(), $folders['/Photos/2024']->id);
	}

	// spec: SEARCH-004.6, SEARCH-004.12
	public function testReadsTheListedFilesOfAFolderButHiddenAndOtherFiles(): void {
		$home = $this->files($this->uid, ['Photos/IMG_0042.JPG', 'Photos/IMG_0042.CR3', 'Photos/IMG_0042.xmp', 'Photos/.IMG_0043.JPG', 'Photos/notes.txt', 'Photos/Day/IMG_0044.JPG']);
		$this->files($this->otherUid, ['Photos/IMG_0045.JPG']);
		$photos = $home->get('Photos')->getId();
		$day = $home->get('Photos/Day')->getId();

		$this->assertEquals([$photos => 3, $day => 1], $this->store()->counts([$photos, $day]));
		$this->assertSame(['IMG_0042.CR3', 'IMG_0042.JPG', 'IMG_0042.xmp', 'IMG_0044.JPG'], self::names($this->store()->files([$photos, $day])));
		$row = array_values(array_filter($this->store()->files([$photos]), static fn (SearchRow $row): bool => $row->name === 'IMG_0042.JPG'))[0];
		$node = $home->get('Photos/IMG_0042.JPG');
		$this->assertEquals(new SearchRow($node->getId(), $photos, 'IMG_0042.JPG', (int)$node->getSize(), $node->getMTime(), $node->getEtag(), 'image/jpeg'), $row);
	}

	// spec: SEARCH-004.4
	public function testReadsTheFilesOfAFolderAfterANameByName(): void {
		$home = $this->files($this->uid, ['Photos/c.jpg', 'Photos/a.jpg', 'Photos/d.jpg', 'Photos/b.jpg', 'Photos/e.jpg']);
		$photos = $home->get('Photos')->getId();

		$this->assertSame(['a.jpg', 'b.jpg'], array_map(static fn (SearchRow $row): string => $row->name, $this->store()->filesAfter($photos, '', 2)));
		$this->assertSame(['c.jpg', 'd.jpg'], array_map(static fn (SearchRow $row): string => $row->name, $this->store()->filesAfter($photos, 'b.jpg', 2)));
		$this->assertSame([], $this->store()->filesAfter($photos, 'e.jpg', 2));
	}

	// spec: SEARCH-004.7
	public function testWalksIntoAShareAndLeavesOutTheOwnersOtherFolders(): void {
		$this->files($this->uid, ['Photos/a.jpg']);
		$theirs = $this->files($this->otherUid, ['Shoot/Day/x.jpg', 'Shoot/.hidden/y.jpg', 'Private/z.jpg']);
		$this->share($theirs->get('Shoot'), Constants::PERMISSION_READ, '/Photos/Shoot');

		$this->assertSame(['/Photos', '/Photos/Shoot', '/Photos/Shoot/Day'], array_keys($this->folders('Photos')));
	}

	// spec: SEARCH-004.7
	public function testNamesAnUnavailableStorageAndWalksItsSibling(): void {
		$this->files($this->uid, ['Photos/Day/a.jpg']);
		$this->mount('/Photos/External', static function (IStorage $storage): IStorage {
			$storage->setAvailability(false);
			return $storage;
		});

		$this->assertSame(['/Photos' => null, '/Photos/Day' => null, '/Photos/External' => SearchFolder::UNAVAILABLE], $this->reasons());
	}

	// spec: SEARCH-004.7
	public function testNamesAStorageTheUserMayNotReadAndWalksItsSibling(): void {
		$this->files($this->uid, ['Photos/Day/a.jpg']);
		/** @psalm-suppress UndefinedClass, MissingDependency, MixedReturnStatement, InvalidReturnType, InvalidReturnStatement the server's own class, which the OCP stubs leave out */
		$this->mount('/Photos/Locked', static fn (IStorage $storage): IStorage => new \OC\Files\Storage\Wrapper\PermissionsMask(['storage' => $storage, 'mask' => Constants::PERMISSION_ALL & ~Constants::PERMISSION_READ]));

		$this->assertSame(['/Photos' => null, '/Photos/Day' => null, '/Photos/Locked' => SearchFolder::NOT_READABLE], $this->reasons());
	}

	// spec: SEARCH-004.7
	public function testNamesAFolderTheUserMayNotReadAndWalksItsSibling(): void {
		$home = $this->files($this->uid, ['Photos/Day/a.jpg', 'Photos/Locked/b.jpg', 'Photos/Locked/Inner/c.jpg']);
		$locked = $home->get('Photos/Locked');
		$locked->getStorage()->getCache()->update($locked->getId(), ['permissions' => Constants::PERMISSION_ALL & ~Constants::PERMISSION_READ]);

		$this->assertSame(['/Photos' => null, '/Photos/Day' => null, '/Photos/Locked' => SearchFolder::NOT_READABLE], $this->reasons());
	}

	// spec: SEARCH-004.1, SEARCH-004.6, SEARCH-004.12
	public function testTheServiceFindsAPairOverTheFileCache(): void {
		$this->files($this->uid, ['Photos/A/IMG_0042.JPG', 'Photos/A/IMG_0042.CR3', 'Photos/A/IMG_0041.JPG', 'Photos/.thumbs/IMG_0042.JPG', 'Photos/B/IMG_1042.JPG']);
		$this->files($this->otherUid, ['Photos/IMG_0042.JPG']);
		$user = $this->users->get($this->uid);
		assert($user !== null);

		$page = $this->service()->page($user, '0042', '', '', '');

		$this->assertSame([['/', '/Photos/A', 'IMG_0042', ['IMG_0042.CR3', 'IMG_0042.JPG']]], array_map(static fn (array $match): array => [$match['root'], $match['folder'], $match['name'], array_column($match['files'], 'name')], $page['matches']));
		$this->assertSame(3, $page['scanned']);
		$this->assertNull($page['nextCursor']);
		$this->assertSame([], $page['unreadable']);
	}

	// spec: SEARCH-004.3
	public function testAPageReadsAtMostAThousandRowsInAFewQueries(): void {
		$home = $this->home($this->uid);
		$this->bulk($this->folderAt($home, 'Photos'), ['Big'], 2_500);
		$user = $this->users->get($this->uid);
		assert($user !== null);
		$counter = new QueryCounter(Server::get(IConfig::class));
		$service = $this->service();

		[$first, $queries] = $counter->count(fn (): array => $service->page($user, 'img', '', '', ''));

		$this->assertSame(999, $first['scanned']);
		$this->assertLessThanOrEqual(12, $queries);
		$second = $service->page($user, 'img', '', '', (string)$first['nextCursor']);
		$this->assertSame('IMG_0999', $second['matches'][0]['name']);
	}
}
