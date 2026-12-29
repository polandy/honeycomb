<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Service\Files\StorageFreshness;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Trash\TrashBinGuard;
use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCA\Honeycomb\Service\Trash\TrashService;
use OCA\Honeycomb\Tests\Immich\FakeCacheFactory;
use OCP\App\IAppManager;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Config\IUserConfig;
use OCP\Files\Cache\ICache;
use OCP\Files\Cache\ICacheEntry;
use OCP\Files\Cache\IScanner;
use OCP\Files\File;
use OCP\Files\FileInfo;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\Node;
use OCP\Files\NotFoundException;
use OCP\Files\Storage\IStorage;
use OCP\IAppConfig;
use OCP\IUser;
use OCP\Lock\LockedException;
use Psr\Log\LoggerInterface;

/** Alice's files and a `TrashService` over them, for the tests of `TrashService`. */
trait TrashServiceFixtures {
	use FakeFileIdSearch;
	use KeepsTrash;
	use StatsFixture;
	use ProtectsOriginals;

	/** Whether bob sees alice's files too, for runs of two users. */
	private bool $bobSharesFiles = false;
	/** What a test looks at while a file is deleted, given its id. */
	private ?\Closure $whileDeleting = null;
	/** @var list<int> file ids in the order they were trashed */
	private array $trashed = [];

	/** @var array<int, int> the clock's second at the end of each file's delete, by file id */
	private array $trashedAt = [];

	private ?FakeClock $clock = null;

	private ?FakeFlagStore $flags = null;

	/** The trash locks of the requests, shared by every service a test builds. */
	private ?FakeLocks $trashLocks = null;

	private function trashLocks(): FakeLocks {
		return $this->trashLocks ??= new FakeLocks();
	}

	/** The flag rows the service checks and removes. */
	private function flags(): FakeFlagStore {
		return $this->flags ??= new FakeFlagStore();
	}

	private function clock(): FakeClock {
		return $this->clock ??= new FakeClock();
	}

	private function user(): IUser {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('alice');
		return $user;
	}

	/** A file of alice's that records its delete, or throws `$failure` instead, and has no id once deleted, as in Nextcloud; `$size` bytes against a trash bin size of 1000, unreadable after `$sizeReads` reads; its delete takes `$seconds`; another request holds it for the first `$heldTries` deletes; `$freshEtag` is the ETag a rescan finds; `$folder` its parent; `$onCheck` runs at its first check, `$onDelete` in the middle of its delete. */
	private function file(int $id, string $name, string $mime = 'image/jpeg', bool $deletable = true, ?\Throwable $failure = null, int $size = 1, bool $trashBin = true, int $seconds = 0, int $sizeReads = PHP_INT_MAX, int $heldTries = 0, ?string $freshEtag = null, ?Folder $folder = null, ?\Closure $onCheck = null, ?\Closure $onDelete = null): File {
		$storage = $this->createStub(IStorage::class);
		$cache = $this->createStub(ICache::class);
		$entry = $this->createStub(ICacheEntry::class);
		$entry->method('getEtag')->willReturn($freshEtag ?? "etag-$id");
		$cache->method('get')->willReturn($entry);
		$storage->method('getCache')->willReturn($cache);
		$storage->method('getScanner')->willReturn($this->createStub(IScanner::class));
		$storage->method('instanceOfStorage')->willReturnCallback(static fn (string $class): bool => $trashBin && $class === 'OCA\Files_Trashbin\Storage');
		$parent = $folder;
		if ($parent === null) {
			$parent = $this->createStub(Folder::class);
			$parent->method('getId')->willReturn(99);
			$parent->method('getPath')->willReturn('/alice/files/Fixtures');
			$parent->method('getFreeSpace')->willReturn(FileInfo::SPACE_UNLIMITED);
		}
		$file = $this->createStub(File::class);
		$file->method('getParent')->willReturn($parent);
		$file->method('getStorage')->willReturn($storage);
		$file->method('getInternalPath')->willReturn("files/$name");
		$file->method('getSize')->willReturnCallback(function () use ($id, $size, &$sizeReads): int {
			return in_array($id, $this->trashed, true) || $sizeReads-- <= 0 ? throw new NotFoundException() : $size;
		});
		$file->method('getId')->willReturnCallback(fn (): int => in_array($id, $this->trashed, true) ? throw new NotFoundException() : $id);
		$file->method('getName')->willReturn($name);
		$file->method('getPath')->willReturn("/alice/files/Photos/$name");
		$file->method('getMimetype')->willReturn($mime);
		$file->method('getEtag')->willReturn("etag-$id");
		$file->method('isDeletable')->willReturnCallback(static function () use ($deletable, &$onCheck): bool {
			$run = $onCheck;
			$onCheck = null;
			if ($run !== null) {
				$run();
			}
			return $deletable;
		});
		$file->method('delete')->willReturnCallback(function () use ($id, $failure, $seconds, $onDelete, &$heldTries): void {
			if ($heldTries-- > 0) {
				throw new LockedException("file $id");
			}
			$this->clock()->now += $seconds;
			if ($onDelete !== null) {
				$onDelete();
			}
			if ($failure !== null) {
				throw $failure;
			}
			if ($this->whileDeleting !== null) {
				($this->whileDeleting)($id);
			}
			$this->trashed[] = $id;
			$this->trashedAt[$id] = $this->clock()->now;
		});
		return $file;
	}

	/**
	 * Alice's photos: the files she reaches by id and by search.
	 * @param array<int, Node> $nodes
	 */
	private function userPhotos(array $nodes): UserPhotos {
		$userFolder = $this->createStub(Folder::class);
		$byId = static fn (int $id): ?Node => $nodes[$id] ?? null;
		$userFolder->method('getFirstNodeById')->willReturnCallback($byId);
		$userFolder->method('search')->willReturnCallback(self::fileIdSearch($byId));
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturnMap([['alice', $userFolder], ...($this->bobSharesFiles ? [['bob', $userFolder]] : [])]);
		return new UserPhotos(new UserFolderResolver($root));
	}

	/** @param array<int, Node> $nodes alice's nodes by file id */
	private function service(array $nodes, bool $trashBin = true, ?LoggerInterface $logger = null): TrashService {
		$apps = $this->createStub(IAppManager::class);
		$apps->method('isEnabledForUser')->willReturnCallback(static fn (string $app): bool => $app === 'files_trashbin' && $trashBin);
		$userConfig = $this->createStub(IUserConfig::class);
		$userConfig->method('getValueString')->willReturnArgument(3);
		$appConfig = $this->createStub(IAppConfig::class);
		$appConfig->method('getValueString')->willReturn('1000');
		$guard = new TrashBinGuard($userConfig, $appConfig);
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->clock()->now);
		$spacing = new TrashNameSpacing($time, $this->clock(), $this->trashLocks(), new FakeCacheFactory(), new LockWait($this->clock()), $logger ?? $this->createStub(LoggerInterface::class));
		return new TrashService($this->userPhotos($nodes), $apps, $guard, $spacing, $this->flags(), $logger ?? $this->createStub(LoggerInterface::class), $this->stats(), new LockWait($this->clock()), new StorageFreshness(), $this->originalsGuard(), $this->fileAudit(), $this->trashArrival());
	}

	/**
	 * The request form of a picture: each file id with its listed ETag.
	 * @return list<array{fileId: int, etag: string}>
	 */
	private static function picture(int ...$fileIds): array {
		return array_values(array_map(static fn (int $id): array => ['fileId' => $id, 'etag' => "etag-$id"], $fileIds));
	}

	/** @return list<list<array{fileId: int, result: string}>> */
	private static function results(array $pictures): array {
		/** @var list<list<array{fileId: int, result: string}>> */
		return json_decode(json_encode($pictures, JSON_THROW_ON_ERROR), true, flags: JSON_THROW_ON_ERROR);
	}
}
