<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\ImmichCopy;

use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCP\Files\Cache\IScanner;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\Node;
use OCP\Files\NotEnoughSpaceException;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\Files\Storage\IStorage;

/** Alice's files with their bytes, in memory, behind `OCP\Files` stubs: what a copy creates, writes, renames and trashes. */
trait FakeCopyTree {
	private const string COPY_ROOT = '/alice/files';

	/** @var array<string, string> file path below the user folder (no leading slash) → bytes */
	private array $bytes = [];
	/** @var array<string, int> file path → id */
	private array $ids = [];
	/** @var array<string, true> folder paths, '' the user folder */
	private array $dirs = ['' => true];
	/** @var array<string, true> folders that take no new file */
	private array $lockedDirs = [];
	/** @var list<string> paths in the order they went to the trash bin */
	private array $trashBin = [];
	/** @var list<string> `rename <from> <to>` in order */
	private array $renames = [];
	/** @var array<string, \Closure(): void> final path → what happens right before a part is renamed to it */
	private array $beforeRename = [];
	/** @var array<string, \Throwable> final path → what renaming a part to it throws */
	private array $renameFailures = [];
	/** @var array<string, string> file path → an etag other than the one its bytes give */
	private array $etags = [];
	/** Bytes a part takes before the storage is full; null for no limit. */
	private ?int $freeBytes = null;
	private int $nextId = 500;
	/** @var list<int> file ids lost because a rename took their path, as core does it */
	private array $lost = [];

	private function putFile(string $path, string $bytes): void {
		$this->bytes[$path] = $bytes;
		$this->ids[$path] = $this->nextId++;
		for ($dir = dirname($path); $dir !== '.' && $dir !== ''; $dir = dirname($dir)) {
			$this->dirs[$dir] = true;
		}
	}

	/** The etag Nextcloud would give the bytes. */
	private static function etagOf(string $bytes): string {
		return 'etag-' . hash('xxh3', $bytes);
	}

	private function copyFolders(): UserFolderResolver {
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturn($this->copyFolder(''));
		return new UserFolderResolver($root);
	}

	/** @return list<string> the paths of every file, sorted */
	private function filePaths(): array {
		$paths = array_keys($this->bytes);
		sort($paths);
		return $paths;
	}

	private function copyNode(string $path): ?Node {
		return isset($this->dirs[$path]) ? $this->copyFolder($path) : (isset($this->bytes[$path]) ? $this->copyFile($path) : null);
	}

	private static function folderId(string $path): int {
		return crc32($path);
	}

	private function copyFolder(string $path): Folder {
		$join = static fn (string $name): string => ltrim($path . '/' . trim($name, '/'), '/');
		$folder = $this->createStub(Folder::class);
		$folder->method('getId')->willReturnCallback(static fn (): int => self::folderId($path));
		$folder->method('getPath')->willReturn(rtrim(self::COPY_ROOT . '/' . $path, '/'));
		$folder->method('getName')->willReturn(basename($path));
		$storage = $this->createStub(IStorage::class);
		$storage->method('getScanner')->willReturn($this->createStub(IScanner::class));
		$folder->method('getStorage')->willReturn($storage);
		$folder->method('isCreatable')->willReturnCallback(fn (): bool => !isset($this->lockedDirs[$path]));
		$folder->method('nodeExists')->willReturnCallback(fn (string $name): bool => $this->copyNode($join($name)) !== null);
		$folder->method('get')->willReturnCallback(fn (string $name): Node => $this->copyNode($join($name)) ?? throw new NotFoundException($name));
		$folder->method('getFirstNodeById')->willReturnCallback(function (int $id): ?Node {
			$path = array_search($id, $this->ids, true);
			return is_string($path) ? $this->copyFile($path) : null;
		});
		$folder->method('getDirectoryListing')->willReturnCallback(fn (): array => array_values(array_filter(
			array_map($this->copyNode(...), [...array_keys($this->dirs), ...array_keys($this->bytes)]),
			static fn (?Node $node): bool => $node !== null && dirname($node->getPath()) === rtrim(self::COPY_ROOT . '/' . $path, '/'),
		)));
		$folder->method('newFolder')->willReturnCallback(function (string $name) use ($path, $join): Folder {
			if (isset($this->lockedDirs[$path])) {
				throw new NotPermittedException($name);
			}
			$this->dirs[$join($name)] = true;
			return $this->copyFolder($join($name));
		});
		$folder->method('newFile')->willReturnCallback(function (string $name, mixed $content = null) use ($path, $join): File {
			if (isset($this->lockedDirs[$path])) {
				throw new NotPermittedException($name);
			}
			$this->putFile($join($name), is_string($content) ? $content : '');
			return $this->copyFile($join($name));
		});
		$folder->method('delete')->willReturnCallback(function () use ($path): void {
			unset($this->dirs[$path]);
		});
		return $folder;
	}

	private function copyFile(string $path): File {
		$file = $this->createStub(File::class);
		$file->method('getId')->willReturnCallback(fn (): int => $this->ids[$path] ?? 0);
		$file->method('getName')->willReturn(basename($path));
		$file->method('getStorage')->willReturn($this->createStub(IStorage::class));
		$file->method('getPath')->willReturn(self::COPY_ROOT . '/' . $path);
		$file->method('getEtag')->willReturnCallback(fn (): string => $this->etags[$path] ?? self::etagOf($this->bytes[$path] ?? ''));
		$file->method('getSize')->willReturnCallback(fn (): int => strlen($this->bytes[$path] ?? ''));
		$file->method('hash')->willReturnCallback(fn (string $type, bool $raw = false): string => hash($type, $this->bytes[$path] ?? '', $raw));
		$file->method('getContent')->willReturnCallback(fn (): string => $this->bytes[$path] ?? throw new NotFoundException($path));
		$file->method('putContent')->willReturnCallback(function (mixed $data) use ($path): void {
			$bytes = is_resource($data) ? (string)stream_get_contents($data) : (string)$data;
			if (is_resource($data)) {
				// Nextcloud's View closes a stream it was given once it copied it.
				fclose($data);
			}
			if ($this->freeBytes !== null && strlen($bytes) > $this->freeBytes) {
				throw new NotEnoughSpaceException('the fake tree is full');
			}
			$this->bytes[$path] = $bytes;
		});
		$file->method('move')->willReturnCallback(function (string $to) use ($path): Node {
			$target = substr($to, strlen(self::COPY_ROOT . '/'));
			($this->beforeRename[$target] ?? static function (): void {
			})();
			if (isset($this->renameFailures[$target])) {
				throw $this->renameFailures[$target];
			}
			if (!isset($this->bytes[$path])) {
				throw new NotFoundException($path);
			}
			if (isset($this->ids[$target])) {
				$this->lost[] = $this->ids[$target];
			}
			$this->bytes[$target] = $this->bytes[$path];
			$this->ids[$target] = $this->ids[$path];
			unset($this->bytes[$path], $this->ids[$path]);
			$this->renames[] = "rename $path $target";
			return $this->copyFile($target);
		});
		$file->method('delete')->willReturnCallback(function () use ($path): void {
			unset($this->bytes[$path], $this->ids[$path]);
			$this->trashBin[] = $path;
		});
		return $file;
	}
}
