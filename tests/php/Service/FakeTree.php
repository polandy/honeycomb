<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Service\Move\NameLock;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Trash\TrashBinGuard;
use OCP\Config\IUserConfig;
use OCP\Files\File;
use OCP\Files\FileInfo;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\Mount\IMountPoint;
use OCP\Files\Node;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\Files\Search\ISearchComparison;
use OCP\Files\Search\ISearchQuery;
use OCP\Files\Storage\IStorage;
use OCP\IAppConfig;
use OCP\IUser;
use OCP\Lock\ILockingProvider;
use OCP\Lock\LockedException;
use PHPUnit\Framework\Assert;
use Psr\Log\NullLogger;

/** An in-memory tree of alice's files under `/alice/files` that `OCP\Files` stubs read and change. */
trait FakeTree {
	use SharedStorages;

	private const string TREE_ROOT = '/alice/files';

	/** @var array<int, string> file id → path below the user's files, with a leading `/` */
	private array $files = [];
	/** @var array<string, int> folder path → folder id; `/` is the user's folder */
	private array $folders = ['/' => 1000];
	/** @var array<int, true> */
	private array $undeletable = [];
	/** @var array<int, true> file ids on a storage without a trash bin */
	private array $noTrashBin = [];
	/** @var array<string, true> folder paths the user may not create in */
	private array $readOnly = [];
	/** @var array<string, true> folder paths the user may not read */
	private array $unreadable = [];
	/** @var array<string, true> folder paths where another storage is mounted, as a share or a group folder */
	private array $mounts = [];
	/** @var array<string, true> folder paths received as a share without the download permission */
	private array $noDownload = [];
	/** @var array<int, \Throwable> file id → what its next move throws */
	private array $moveFailures = [];
	/** @var array<int, \Throwable> file id → what reading its ETag throws */
	private array $etagFailures = [];

	/** @var array<int, \Throwable> */
	private array $deleteFailures = [];
	/** @var array<int, int> file id → how many of its next moves or deletes meet another request's lock */
	private array $heldLocks = [];
	/** @var array<int, int> file id → the id it gets when it moves, as across storages */
	private array $newIds = [];
	/** @var list<int> file ids in the order they went to the trash bin */
	private array $trashed = [];
	/** @var array<int, string> file id → its MIME type where its extension does not tell it */
	private array $mimes = [];
	/** @var list<string> in the order they happened: `move <id> <path>`, `mkdir <path>` and `rmdir <path>` */
	private array $log = [];
	/** @var array<string, int> folder path → changes since the start, which its ETag carries */
	private array $folderChanges = [];
	/** @var array<int, \Closure(): void> file id → what happens in the folder right after its delete */
	private array $afterDelete = [];
	/** @var array<int, \Closure(): void> file id → what happens right after its next move, as another client writing meanwhile */
	private array $afterMove = [];
	/** @var array<int, \Closure(): void> file id → what happens right after its next copy */
	private array $afterCopy = [];
	/** @var list<int> file ids lost because a move, a copy or a new file took their path */
	private array $overwritten = [];
	/** @var array<int, string> file id → its bytes where they are not `content-<id>` */
	private array $contents = [];
	/** @var array<int, \Throwable> file id → what its next copy throws */
	private array $copyFailures = [];
	/** @var array<int, int> file id → how often it changed, which its ETag carries */
	private array $fileChanges = [];
	/** The free bytes every folder's storage reports. */
	private int|float $freeSpace = FileInfo::SPACE_UNLIMITED;
	/** The id the next copy or new file gets. */
	private int $nextFileId = 5000;
	private ?ILockingProvider $treeLocks = null;

	private function treeUser(): IUser {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('alice');
		return $user;
	}

	private function treeRoot(): IRootFolder {
		$root = $this->createStub(IRootFolder::class);
		// bob sees the same tree, for jobs of two users.
		$root->method('getUserFolder')->willReturnMap([['alice', $this->treeFolder('/')], ['bob', $this->treeFolder('/')]]);
		return $root;
	}

	/** The lock on target names; other requests hold what `$treeLocks` holds. */
	private function nameLock(?FakeClock $clock = null): NameLock {
		return new NameLock($this->treeLocks ??= new FakeLocks(), new LockWait($clock ?? new FakeClock()), new NullLogger());
	}

	/** The trash bin guard with alice's trash bin size, `-1` for none, and none on the server. */
	private function treeTrashBin(string $userSize = '-1'): TrashBinGuard {
		$userConfig = $this->createStub(IUserConfig::class);
		$userConfig->method('getValueString')->willReturn($userSize);
		$appConfig = $this->createStub(IAppConfig::class);
		$appConfig->method('getValueString')->willReturn('-1');
		return new TrashBinGuard($userConfig, $appConfig);
	}

	/**
	 * Adds files by id and path, and their folders.
	 * @param array<int, string> $files
	 */
	private function addFiles(array $files): void {
		foreach ($files as $id => $path) {
			$this->files[$id] = $path;
			$this->addFolder(dirname($path));
		}
	}

	/**
	 * Adds files as another client would while honeycomb runs, so their folders' ETags change.
	 * @param array<int, string> $files
	 */
	private function addFilesLater(array $files): void {
		$this->addFiles($files);
		foreach ($files as $path) {
			$this->changeFolder(dirname($path));
		}
	}

	/** Changes the folder's ETag, as core's propagation does for a change inside it. */
	private function changeFolder(string $path): void {
		$this->folderChanges[$path] = ($this->folderChanges[$path] ?? 0) + 1;
	}

	private function addFolder(string $path): void {
		for ($folder = $path; !isset($this->folders[$folder]); $folder = dirname($folder)) {
			$this->folders[$folder] = 2000 + count($this->folders);
		}
	}

	private function treeNode(string $path): ?Node {
		$path = '/' . trim($path, '/');
		if (isset($this->folders[$path])) {
			return $this->treeFolder($path);
		}
		$id = array_search($path, $this->files, true);
		return $id === false ? null : $this->treeFile($id);
	}

	private function treeFolder(string $path): Folder {
		$folder = $this->createStub(Folder::class);
		$folder->method('getId')->willReturn($this->folders[$path]);
		$folder->method('getName')->willReturn(basename($path));
		$folder->method('getFreeSpace')->willReturnCallback(fn (): int|float => $this->freeSpace);
		$folder->method('getPath')->willReturn(rtrim(self::TREE_ROOT . $path, '/'));
		$folder->method('getEtag')->willReturnCallback(fn (): string => 'etag-folder' . $path . (isset($this->folderChanges[$path]) ? '-' . $this->folderChanges[$path] : ''));
		$folder->method('getMountPoint')->willReturnCallback(fn (): IMountPoint => $this->treeMount($path));
		$folder->method('getStorage')->willReturnCallback(fn (): IStorage => $this->treeStorage($path) ?? $this->ownStorage());
		$folder->method('getRelativePath')->willReturnCallback(static fn (string $full): ?string => match (true) {
			$full === rtrim(self::TREE_ROOT . $path, '/') => '/',
			str_starts_with($full, rtrim(self::TREE_ROOT . $path, '/') . '/') => substr($full, strlen(rtrim(self::TREE_ROOT . $path, '/'))),
			default => null,
		});
		$folder->method('isCreatable')->willReturnCallback(fn (): bool => !isset($this->readOnly[$path]));
		$folder->method('isReadable')->willReturnCallback(fn (): bool => !isset($this->unreadable[$path]));
		$folder->method('getFirstNodeById')->willReturnCallback(fn (int $id): ?Node => isset($this->files[$id]) ? $this->treeFile($id) : null);
		$folder->method('get')->willReturnCallback(function (string $relative) use ($path): Node {
			$full = rtrim($path, '/') . '/' . trim($relative, '/');
			foreach (array_keys($this->unreadable) as $hidden) {
				if (str_starts_with($full, $hidden . '/')) {
					throw new NotPermittedException();
				}
			}
			return $this->treeNode($full) ?? throw new NotFoundException($full);
		});
		$folder->method('nodeExists')->willReturnCallback(fn (string $relative): bool => $this->treeNode(rtrim($path, '/') . '/' . $relative) !== null);
		$folder->method('search')->willReturnCallback(fn (ISearchQuery $query): array => $this->treeSearch($path, $query));
		$folder->method('getDirectoryListing')->willReturnCallback(fn (): array => array_values(array_filter(
			array_map($this->treeNode(...), [...array_keys($this->folders), ...array_values($this->files)]),
			static fn (?Node $node): bool => $node !== null && $node->getPath() !== rtrim(self::TREE_ROOT . $path, '/') && dirname($node->getPath()) === rtrim(self::TREE_ROOT . $path, '/'),
		)));
		$folder->method('newFolder')->willReturnCallback(function (string $name) use ($path): Folder {
			$new = rtrim($path, '/') . '/' . $name;
			$this->folders[$new] = 2000 + count($this->folders);
			$this->log[] = "mkdir $new";
			return $this->treeFolder($new);
		});
		$folder->method('newFile')->willReturnCallback(function (string $name, mixed $content = null) use ($path): File {
			$new = rtrim($path, '/') . '/' . $name;
			$this->treeOverwrite($new);
			$id = $this->nextFileId++;
			$this->files[$id] = $new;
			$this->contents[$id] = is_string($content) ? $content : '';
			$this->log[] = "new $id $new";
			return $this->treeFile($id);
		});
		$folder->method('delete')->willReturnCallback(function () use ($path): void {
			unset($this->folders[$path]);
			$this->log[] = "rmdir $path";
		});
		return $folder;
	}

	private function treeFile(int $id): File {
		$path = $this->files[$id];
		$file = $this->createStub(File::class);
		$file->method('getId')->willReturn($id);
		$file->method('getName')->willReturn(basename($path));
		$file->method('getPath')->willReturn(self::TREE_ROOT . $path);
		$file->method('getEtag')->willReturnCallback(fn (): string => isset($this->etagFailures[$id]) ? throw $this->etagFailures[$id] : "etag-$id" . (isset($this->fileChanges[$id]) ? '-' . $this->fileChanges[$id] : ''));
		$file->method('getContent')->willReturnCallback(fn (): string => $this->contents[$id] ?? "content-$id");
		$file->method('putContent')->willReturnCallback(function (mixed $data) use ($id): void {
			$this->contents[$id] = is_string($data) ? $data : '';
			$this->fileChanges[$id] = ($this->fileChanges[$id] ?? 0) + 1;
		});
		$file->method('copy')->willReturnCallback(function (string $target) use ($id): Node {
			$this->treeLock($id);
			if (isset($this->copyFailures[$id])) {
				$failure = $this->copyFailures[$id];
				unset($this->copyFailures[$id]);
				throw $failure;
			}
			$path = substr($target, strlen(self::TREE_ROOT));
			if (!isset($this->folders[dirname($path)]) || isset($this->folders[$path])) {
				throw new NotPermittedException("cannot copy $id to $path");
			}
			$this->treeOverwrite($path);
			$newId = $this->nextFileId++;
			$this->files[$newId] = $path;
			$this->contents[$newId] = $this->contents[$id] ?? "content-$id";
			$this->log[] = "copy $id $path";
			$this->treeHook($this->afterCopy, $id);
			return $this->treeFile($newId);
		});
		$file->method('getMountPoint')->willReturnCallback(fn (): IMountPoint => $this->treeMount($path));
		$file->method('getMimetype')->willReturn($this->mimes[$id] ?? match (strtolower(pathinfo($path, PATHINFO_EXTENSION))) {
			'jpg' => 'image/jpeg',
			'raf' => 'image/x-fuji-raf',
			'cr2', 'nef' => 'image/x-dcraw',
			'txt' => 'text/plain',
			'mov' => 'video/quicktime',
			default => 'application/octet-stream',
		});
		$file->method('isDeletable')->willReturn(!isset($this->undeletable[$id]));
		$file->method('getSize')->willReturn(100 * $id);
		$file->method('getOwner')->willReturn($this->treeUser());
		$file->method('getParent')->willReturnCallback(fn (): Folder => $this->treeFolder(dirname($path)));
		$storage = $this->createStub(IStorage::class);
		$storage->method('getId')->willReturn('home::alice');
		$storage->method('instanceOfStorage')->willReturnCallback(fn (string $class): bool => !isset($this->noTrashBin[$id]) && $class === 'OCA\\Files_Trashbin\\Storage');
		$file->method('getStorage')->willReturnCallback(fn (): IStorage => $this->treeStorage($path) ?? $storage);
		$file->method('delete')->willReturnCallback(function () use ($id, $path): void {
			$this->treeLock($id);
			if (isset($this->deleteFailures[$id])) {
				throw $this->deleteFailures[$id];
			}
			unset($this->files[$id]);
			$this->trashed[] = $id;
			$this->changeFolder(dirname($path));
			($this->afterDelete[$id] ?? static function (): void {
			})();
		});
		$file->method('move')->willReturnCallback(function (string $target) use ($id): Node {
			$this->treeLock($id);
			if (isset($this->moveFailures[$id])) {
				$failure = $this->moveFailures[$id];
				unset($this->moveFailures[$id]);
				throw $failure;
			}
			$path = substr($target, strlen(self::TREE_ROOT));
			if (!isset($this->folders[dirname($path)]) || isset($this->folders[$path])) {
				throw new NotPermittedException("cannot move $id to $path");
			}
			unset($this->files[$id]);
			$this->treeOverwrite($path);
			$newId = $this->newIds[$id] ?? $id;
			unset($this->newIds[$id]);
			$this->files[$newId] = $path;
			$this->log[] = "move $id $path";
			$this->treeHook($this->afterMove, $id);
			return $this->treeFile($newId);
		});
		return $file;
	}

	/**
	 * The files below the folder whose name is like the query's `name like` pattern, as core's search answers it.
	 * @return list<File>
	 */
	private function treeSearch(string $path, ISearchQuery $query): array {
		$like = $query->getSearchOperation();
		Assert::assertInstanceOf(ISearchComparison::class, $like);
		Assert::assertSame([ISearchComparison::COMPARE_LIKE, 'name', 0], [$like->getType(), $like->getField(), $query->getLimit()]);
		$value = $like->getValue();
		Assert::assertIsString($value);
		$pattern = '/^' . str_replace('%', '.*', preg_quote($value, '/')) . '$/i';
		$below = rtrim($path, '/') . '/';
		$found = array_filter($this->files, static fn (string $file): bool => str_starts_with($file, $below) && preg_match($pattern, basename($file)) === 1);
		return array_map($this->treeFile(...), array_keys($found));
	}

	/** Loses the file at the path for good, as core does when a move, a copy or a new file takes it: no trash bin, no version. */
	private function treeOverwrite(string $path): void {
		$lost = array_search($path, $this->files, true);
		if ($lost !== false) {
			unset($this->files[$lost]);
			$this->overwritten[] = $lost;
		}
	}

	/**
	 * Runs the file's hook once.
	 * @param array<int, \Closure(): void> $hooks
	 */
	private function treeHook(array &$hooks, int $id): void {
		$hook = $hooks[$id] ?? null;
		unset($hooks[$id]);
		if ($hook !== null) {
			$hook();
		}
	}

	/** Throws as core's file locking does while another request holds the file. */
	private function treeLock(int $id): void {
		if (($this->heldLocks[$id] ?? 0) > 0) {
			$this->heldLocks[$id]--;
			throw new LockedException("file $id");
		}
	}

	/** The storage of the share without download the path lies in, else null. */
	private function treeStorage(string $path): ?IStorage {
		foreach (array_keys($this->noDownload) as $root) {
			if ($path === $root || str_starts_with($path, $root . '/')) {
				return $this->sharedStorage(download: false, id: "shared::$root");
			}
		}
		return null;
	}

	/** The mount of the deepest mount root on the path; the user's home is mounted at `/alice/`. */
	private function treeMount(string $path): IMountPoint {
		$roots = array_filter(array_keys($this->mounts), static fn (string $root): bool => $path === $root || str_starts_with($path, $root . '/'));
		usort($roots, static fn (string $a, string $b): int => strlen($b) - strlen($a));
		$mount = $this->createStub(IMountPoint::class);
		$mount->method('getMountPoint')->willReturn($roots === [] ? '/alice/' : self::TREE_ROOT . $roots[0] . '/');
		$mount->method('getMountType')->willReturn($roots === [] ? '' : 'shared');
		return $mount;
	}
}
