<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Folder;

use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCP\Files\Cache\IScanner;
use OCP\Files\File;
use OCP\Files\FileInfo;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\Node;
use OCP\Files\NotFoundException;
use OCP\Files\Storage\IStorage;
use OCP\IUser;

/** An in-memory tree of alice's files under `/alice/files`, read and deleted through `OCP\Files` stubs. */
trait FolderTreeFixture {
	private const string HOME = '/alice/files';

	/** @var array<string, int> the id of each folder by its path below the user's files, '' for the home */
	private array $folderIds = ['' => 1];
	/** @var array<string, array{int, int}> the id and size of each file by its path */
	private array $fileSpecs = [];
	/** @var array<string, true> the paths that are gone */
	private array $gone = [];
	/** @var array<string, true> the paths a delete leaves in place */
	private array $stays = [];
	/** @var array<string, true> folders in a received share */
	private array $received = [];
	/** @var array<string, true> folders without the delete permission */
	private array $undeletable = [];
	/** @var list<string> the storage classes every node's storage is */
	private array $storages = ['OCA\Files_Trashbin\Storage'];
	/** @var array<string, \Exception> what listing a folder throws, by its path */
	private array $listingFailures = [];
	private ?\Exception $deleteFailure = null;
	/** @var list<string> the folders whose delete was called */
	private array $deleted = [];
	private int $nextId = 100;

	/** Adds folders and their parents. */
	private function addFolders(string ...$paths): void {
		foreach ($paths as $path) {
			$parts = explode('/', trim($path, '/'));
			for ($i = 1; $i <= count($parts); $i++) {
				$this->folderIds['/' . implode('/', array_slice($parts, 0, $i))] ??= $this->nextId++;
			}
		}
	}

	/** Adds files of `$size` bytes and their folders. */
	private function addFiles(int $size, string ...$paths): void {
		foreach ($paths as $path) {
			$this->addFolders(dirname($path));
			$this->fileSpecs[$path] = [$this->nextId++, $size];
		}
	}

	private function user(): IUser {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('alice');
		return $user;
	}

	private function resolver(): UserFolderResolver {
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturnCallback(fn (): Folder => $this->folderAt(''));
		return new UserFolderResolver($root);
	}

	private function exists(string $path): bool {
		return !isset($this->gone[$path]) && (isset($this->folderIds[$path]) || isset($this->fileSpecs[$path]));
	}

	/** @return list<string> the existing paths directly below `$path` */
	private function childrenOf(string $path): array {
		$all = array_merge(array_keys(array_diff_key($this->folderIds, ['' => 0])), array_keys($this->fileSpecs));
		return array_values(array_filter($all, fn (string $each): bool => dirname($each) === ($path === '' ? '/' : $path) && $this->exists($each)));
	}

	private function storage(): IStorage {
		$storage = $this->createStub(IStorage::class);
		$storage->method('instanceOfStorage')->willReturnCallback(fn (string $class): bool => in_array($class, $this->storages, true));
		$storage->method('getScanner')->willReturn($this->createStub(IScanner::class));
		return $storage;
	}

	private function nodeAt(string $path): Node {
		return isset($this->fileSpecs[$path]) ? $this->fileAt($path) : $this->folderAt($path);
	}

	private function fileAt(string $path): File {
		[$id, $size] = $this->fileSpecs[$path];
		$file = $this->createStub(File::class);
		$file->method('getId')->willReturn($id);
		$file->method('getPath')->willReturn(self::HOME . $path);
		$file->method('getName')->willReturn(basename($path));
		$file->method('getSize')->willReturn($size);
		$file->method('getMimetype')->willReturn(match (strtolower(pathinfo($path, PATHINFO_EXTENSION))) {
			'jpg' => 'image/jpeg',
			'nef' => 'image/x-dcraw',
			'heic' => 'image/heic',
			'mov' => 'video/quicktime',
			default => 'application/octet-stream',
		});
		return $file;
	}

	private function folderAt(string $path): Folder {
		$folder = $this->createStub(Folder::class);
		$folder->method('getId')->willReturn($this->folderIds[$path]);
		$folder->method('getPath')->willReturn(self::HOME . $path);
		$folder->method('getName')->willReturn(basename($path));
		$folder->method('isShared')->willReturnCallback(fn (): bool => isset($this->received[$path]));
		$folder->method('isDeletable')->willReturnCallback(fn (): bool => !isset($this->undeletable[$path]));
		$folder->method('getStorage')->willReturnCallback(fn (): IStorage => $this->storage());
		$folder->method('getSize')->willReturnCallback(fn (): int => array_sum(array_map(static fn (array $spec): int => $spec[1], array_filter($this->fileSpecs, static fn (string $each): bool => str_starts_with($each, $path . '/'), ARRAY_FILTER_USE_KEY))));
		$folder->method('getFreeSpace')->willReturn(FileInfo::SPACE_UNLIMITED);
		$folder->method('getOwner')->willReturnCallback(fn (): IUser => $this->user());
		$folder->method('getParent')->willReturnCallback(fn (): Folder => $this->folderAt(dirname($path) === '/' ? '' : dirname($path)));
		$folder->method('getDirectoryListing')->willReturnCallback(fn (): array => isset($this->listingFailures[$path]) ? throw $this->listingFailures[$path] : array_map(fn (string $each): Node => $this->nodeAt($each), $this->childrenOf($path)));
		$folder->method('getRelativePath')->willReturnCallback(static fn (string $full): ?string => $full === self::HOME ? '/' : (str_starts_with($full, self::HOME . '/') ? substr($full, strlen(self::HOME)) : null));
		$folder->method('getFirstNodeById')->willReturnCallback(function (int $id): ?Node {
			$path = array_search($id, $this->folderIds, true);
			if ($path === false) {
				$found = array_filter($this->fileSpecs, static fn (array $spec): bool => $spec[0] === $id);
				$path = array_key_first($found);
			}
			return $path !== null && $this->exists($path) ? $this->nodeAt($path) : null;
		});
		$folder->method('get')->willReturnCallback(function (string $relative): Node {
			$wanted = '/' . trim($relative, '/');
			if (!$this->exists($wanted)) {
				throw new NotFoundException($wanted);
			}
			return $this->nodeAt($wanted);
		});
		$folder->method('getPermissions')->willReturn(31);
		$folder->method('delete')->willReturnCallback(function () use ($path): void {
			$this->deleted[] = $path;
			if ($this->deleteFailure !== null) {
				throw $this->deleteFailure;
			}
			foreach (array_merge(array_keys($this->folderIds), array_keys($this->fileSpecs)) as $each) {
				if (($each === $path || str_starts_with($each, $path . '/')) && !isset($this->stays[$each])) {
					$this->gone[$each] = true;
				}
			}
			foreach (array_keys($this->stays) as $stayed) {
				for ($up = dirname($stayed); str_starts_with($up . '/', $path . '/'); $up = dirname($up)) {
					unset($this->gone[$up]);
				}
			}
		});
		return $folder;
	}
}
