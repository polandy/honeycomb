<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Service\Files\StorageFreshness;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Move\NameLock;
use OCA\Honeycomb\Service\Sidecar\MemberEtags;
use OCA\Honeycomb\Service\Sidecar\SidecarWriter;
use OCA\Honeycomb\Service\Support\LockWait;
use OCP\Constants;
use OCP\Files\Cache\ICache;
use OCP\Files\Cache\ICacheEntry;
use OCP\Files\Cache\IScanner;
use OCP\Files\File;
use OCP\Files\FileInfo;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\Mount\IMountPoint;
use OCP\Files\Node;
use OCP\Files\NotFoundException;
use OCP\Files\Storage\IStorage;
use OCP\IUser;
use Psr\Log\LoggerInterface;
use Psr\Log\NullLogger;

/** A folder of sidecars on a fake disk, and the `SidecarWriter` that writes into it. */
trait FakeSidecarFolder {
	use StatsFixture;
	use RecordsAudit;
	use FakeFileIdSearch;

	private const string FOLDER = '/alice/files/Photos';
	private const int FOLDER_ID = 500;
	private const int NEW_ID = 99;
	private const int RAW_ID = 1;
	private const int JPEG_ID = 2;

	/** @var array<string, string> bytes by name in the folder */
	private array $disk = ['IMG_0001.NEF' => 'raw', 'IMG_0001.NEF.xmp' => 'old', 'IMG_0002.JPG' => 'jpeg'];
	/** @var list<string> */
	private array $events = [];
	/** @var array<string, \Throwable> failures by step: `newFile`, `putContent`, `fopen`, `get` of a file's path */
	private array $failures = [];
	private bool $creatable = true;
	/** @var array<string, int> file ids by name; any other name has `NEW_ID` */
	private array $ids = ['IMG_0001.NEF.xmp' => 9, 'IMG_0001.NEF' => self::RAW_ID, 'IMG_0002.JPG' => self::JPEG_ID];
	/** @var ?\Closure(): void what another program does right after a file was read, once */
	private ?\Closure $afterRead = null;
	private ?FakeLocks $locks = null;
	/** @var ?\Closure(): void what another request does after the check and before the write, once */
	private ?\Closure $afterCheck = null;
	/** Bytes the storage reports less than were sent, once something was written. */
	private int $sizeLoss = 0;
	private ?\Throwable $sizeFailure = null;
	/** @var list<string> the files the user may not update */
	private array $readOnly = [];
	/** @var list<string> the names of the folders below the folder */
	private array $subfolders = [];
	/** How often the folder's listing was read. */
	private int $listings = 0;
	/** The bytes the folder's storage has left, or a negative `FileInfo::SPACE_*` when unknown. */
	private int|float $freeSpace = FileInfo::SPACE_UNKNOWN;
	/** @var array<string, int> modification times by name; others count up from November 2023 with each event */
	private array $mtimes = [];
	/** The modification time a write gives its file, or null to leave it to the count. */
	private ?int $writtenAt = null;
	/** What the next read of a modification time throws, once. */
	private ?\Throwable $mtimeFailure = null;
	/** @var array<string, ?string> bytes another program wrote on the storage behind the file cache, by name; null for deleted */
	private array $behindCache = [];
	/** What asking the storage whether a file changed throws. */
	private ?\Throwable $storageFailure = null;
	/** The flag rows a save records its sidecars' ETags on. */
	private ?FakeFlagStore $flagStore = null;
	/** What the members' folder permits. */
	private int $folderPermissions = Constants::PERMISSION_ALL;
	/** @var list<string> the internal paths the storage rescanned */
	private array $scans = [];

	private function user(string $uid = 'alice'): IUser {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn($uid);
		return $user;
	}

	/** A file of the folder as `OCP\Files` gives it now: its ETag follows its bytes; `$listed` from a listing, which adds UPDATE to a file shared alone. */
	private function node(string $name, Folder $folder, bool $listed = false): File {
		$file = $this->createStub(File::class);
		$file->method('getId')->willReturn($this->ids[$name] ?? self::NEW_ID);
		$file->method('getName')->willReturn($name);
		$file->method('getPath')->willReturn(self::FOLDER . "/$name");
		$file->method('getMimetype')->willReturn(str_ends_with($name, '.xmp') || !str_contains($name, '.') ? 'application/octet-stream' : 'image/jpeg');
		$file->method('getEtag')->willReturnCallback(fn (): string => hash('xxh3', $this->disk[$name]));
		$file->method('getSize')->willReturnCallback(function () use ($name): int {
			if ($this->events !== [] && $this->sizeFailure !== null) {
				throw $this->sizeFailure;
			}
			return strlen($this->disk[$name]) - ($this->events !== [] ? $this->sizeLoss : 0);
		});
		$file->method('getMTime')->willReturnCallback(function () use ($name): int {
			[$failure, $this->mtimeFailure] = [$this->mtimeFailure, null];
			return $failure !== null ? throw $failure : $this->mtimes[$name] ?? 1_700_000_000 + count($this->events);
		});
		$file->method('putContent')->willReturnCallback(function (string $content) use ($name): void {
			$this->failOn('putContent');
			$this->disk[$name] = $content;
			$this->written($name);
			$this->events[] = "put $name";
		});
		$file->method('isReadable')->willReturn(true);
		$file->method('getContent')->willReturnCallback(function () use ($name): string {
			$bytes = $this->disk[$name];
			[$meanwhile, $this->afterRead] = [$this->afterRead, null];
			$meanwhile?->__invoke();
			return $bytes;
		});
		$file->method('fopen')->willReturnCallback(function () use ($name) {
			$this->failOn('fopen');
			return MemoryStream::of($this->disk[$name]);
		});
		$updateable = $listed || !in_array($name, $this->readOnly, true);
		$file->method('isUpdateable')->willReturn($updateable);
		$file->method('getPermissions')->willReturn($updateable ? Constants::PERMISSION_ALL : Constants::PERMISSION_READ);
		$file->method('getParent')->willReturn($folder);
		$file->method('getStorage')->willReturn($this->storage());
		$file->method('getInternalPath')->willReturn("files/Photos/$name");
		$mount = $this->createStub(IMountPoint::class);
		$mount->method('getInternalPath')->willReturn("files/Photos/$name");
		$file->method('getMountPoint')->willReturn($mount);
		return $file;
	}

	/** The folder's storage: it reports the files of `$behindCache` changed, and its rescan takes their bytes into the fake disk. */
	private function storage(): IStorage {
		$cache = $this->createStub(ICache::class);
		$cache->method('get')->willReturnCallback(function (string $path): ICacheEntry|false {
			$name = basename($path);
			if (!isset($this->disk[$name])) {
				return false;
			}
			$entry = $this->createStub(ICacheEntry::class);
			$entry->method('getStorageMTime')->willReturn(1_700_000_000);
			$entry->method('getEtag')->willReturn(hash('xxh3', $this->disk[$name]));
			return $entry;
		});
		$scanner = $this->createStub(IScanner::class);
		$scanner->method('scanFile')->willReturnCallback(function (string $path): ?array {
			$this->scans[] = $path;
			$name = basename($path);
			if (array_key_exists($name, $this->behindCache)) {
				$bytes = $this->behindCache[$name];
				unset($this->behindCache[$name], $this->disk[$name]);
				if ($bytes !== null) {
					$this->disk[$name] = $bytes;
				}
			}
			return null;
		});
		$storage = $this->createStub(IStorage::class);
		$storage->method('getCache')->willReturn($cache);
		$storage->method('getScanner')->willReturn($scanner);
		$storage->method('hasUpdated')->willReturnCallback(fn (string $path): bool => $this->storageFailure !== null ? throw $this->storageFailure : array_key_exists(basename($path), $this->behindCache));
		$storage->method('filemtime')->willReturn(1_700_000_000);
		// Every read goes through `getContent`, whose `$afterRead` the tests hook into.
		$storage->method('file_get_contents')->willReturn(false);
		$storage->method('instanceOfStorage')->willReturn(false);
		$storage->method('file_exists')->willReturnCallback(fn (string $path): bool => isset($this->disk[basename($path)]) || isset($this->behindCache[basename($path)]));
		return $storage;
	}

	private function written(string $name): void {
		if ($this->writtenAt !== null) {
			$this->mtimes[$name] = $this->writtenAt;
		}
	}

	private function failOn(string $step): void {
		if (isset($this->failures[$step])) {
			throw $this->failures[$step];
		}
	}

	/** @param string $nodeNamed the name file id 9 resolves to */
	private function writer(?LoggerInterface $logger = null, string $nodeNamed = 'IMG_0001.NEF.xmp'): SidecarWriter {
		$photos = $this->userPhotos($nodeNamed);
		$logger ??= $this->createStub(LoggerInterface::class);
		$this->flagStore ??= new FakeFlagStore();
		return new SidecarWriter($photos, $logger, $this->stats(), new StorageFreshness(), $this->fileAudit(), $this->sidecarNames(), new MemberEtags($this->flagStore, $photos, $logger));
	}

	/** Alice's files on the fake disk. */
	private function userPhotos(string $nodeNamed = 'IMG_0001.NEF.xmp'): UserPhotos {
		$folder = $this->createStub(Folder::class);
		$folder->method('getPath')->willReturn(self::FOLDER);
		$folder->method('getId')->willReturn(self::FOLDER_ID);
		$folder->method('isReadable')->willReturn(true);
		$folder->method('getPermissions')->willReturnCallback(fn (): int => $this->folderPermissions);
		$folder->method('getStorage')->willReturn($this->storage());
		$folder->method('getInternalPath')->willReturn('files/Photos');
		$folder->method('isCreatable')->willReturnCallback(fn (): bool => $this->creatable);
		$folder->method('getFreeSpace')->willReturnCallback(function (): int|float {
			[$meanwhile, $this->afterCheck] = [$this->afterCheck, null];
			$meanwhile?->__invoke();
			return $this->freeSpace;
		});
		$folder->method('nodeExists')->willReturnCallback(fn (string $name): bool => isset($this->disk[$name]) || in_array($name, $this->subfolders, true));
		$folder->method('newFile')->willReturnCallback(function (string $name, string $content) use ($folder): File {
			$this->failOn('newFile');
			$this->disk[$name] = $content;
			$this->written($name);
			$this->events[] = "write $name";
			return $this->node($name, $folder);
		});
		$userFolder = $this->createStub(Folder::class);
		$byId = function (int $id) use ($folder, $nodeNamed): ?Node {
			if ($id !== 9) {
				$name = array_search($id, $this->ids + ['IMG_0002.JPG.xmp' => self::NEW_ID], true);
				return $name !== false && isset($this->disk[$name]) ? $this->node($name, $folder) : null;
			}
			if (!isset($this->disk['IMG_0001.NEF.xmp'])) {
				return null;
			}
			$this->disk[$nodeNamed] ??= $this->disk['IMG_0001.NEF.xmp'];
			return $this->node($nodeNamed, $folder);
		};
		$userFolder->method('getFirstNodeById')->willReturnCallback($byId);
		$folder->method('getDirectoryListing')->willReturnCallback(function () use ($folder): array {
			$this->listings++;
			return array_map(fn (string $name): Node => $this->node($name, $folder, listed: true), array_keys($this->disk));
		});
		$folder->method('get')->willReturnCallback(fn (string $name): Node => match (true) {
			isset($this->disk[$name]) => $this->node($name, $folder),
			in_array($name, $this->subfolders, true) => $this->createStub(Folder::class),
			default => throw new NotFoundException($name),
		});
		$userFolder->method('getRelativePath')->willReturnCallback(static fn (string $path): string => substr($path, strlen('/alice/files')));
		$userFolder->method('get')->willReturnCallback(function (string $path) use ($folder): Node {
			if ($path === '/Photos') {
				return $folder;
			}
			$this->failOn('get');
			$name = substr($path, strlen('/Photos/'));
			if (in_array($name, $this->subfolders, true)) {
				return $this->createStub(Folder::class);
			}
			if (dirname($path) !== '/Photos' || !isset($this->disk[$name])) {
				throw new NotFoundException($path);
			}
			return $this->node($name, $folder);
		});
		$members = fn (int $id): ?Node => match ($id) {
			self::RAW_ID => $this->node('IMG_0001.NEF', $folder),
			self::JPEG_ID => $this->node('IMG_0002.JPG', $folder),
			default => $byId($id),
		};
		$userFolder->method('search')->willReturnCallback(self::fileIdSearch($members));
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturnMap([['alice', $userFolder]]);
		return new UserPhotos(new UserFolderResolver($root));
	}

	private function sidecarNames(): NameLock {
		return new NameLock($this->locks ??= new FakeLocks(), new LockWait(new FakeClock()), new NullLogger());
	}

	/** A valid XMP packet that differs by its `$label`. */
	private static function packet(string $label): string {
		return '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF label="' . $label . '"></rdf:RDF></x:xmpmeta>';
	}

	private function existing(string $label, ?string $etag = null, ?int $size = null): array {
		return ['fileId' => 9, 'etag' => $etag ?? hash('xxh3', 'old'), 'size' => $size ?? 3, 'content' => base64_encode(self::packet($label))];
	}

	private function created(string $label, string $path = '/Photos/IMG_0002.JPG.xmp'): array {
		return ['path' => $path, 'content' => base64_encode(self::packet($label))];
	}

	/** @param list<array<string, mixed>> $results */
	private function resultsOf(array $results): array {
		return array_column($results, 'result');
	}
}
