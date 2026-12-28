<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Service\Listing\Listing;
use OCA\Honeycomb\Service\Listing\RawHeaderBackfill;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCP\BackgroundJob\IJobList;
use OCP\Config\IUserConfig;
use OCP\Constants;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\Mount\IMountPoint;
use OCP\Files\Node;
use OCP\Files\Storage\IStorage;
use OCP\FilesMetadata\Exceptions\FilesMetadataNotFoundException;
use OCP\FilesMetadata\IFilesMetadataManager;
use OCP\FilesMetadata\Model\IFilesMetadata;
use OCP\IUser;
use PHPUnit\Framework\MockObject\Stub;

/** Stubs of `OCP\Files` for the user `alice`, whose files live under `/alice/files`. */
trait FakeFiles {
	use FakeFileIdSearch;

	private const string USER_ROOT = '/alice/files';

	/** @var list<string> the folders whose listing was read, by path below the user's files */
	private array $listed = [];

	private ?NodeListedFiles $nodeListedFiles = null;

	/** The listed files read from the stubbed nodes, one per test. */
	private function listedFiles(): NodeListedFiles {
		return $this->nodeListedFiles ??= new NodeListedFiles();
	}

	/** @return list<array<string, mixed>> */
	private function entriesOf(Listing $listing): array {
		return json_decode(json_encode($listing->jsonSerialize()['entries'], JSON_THROW_ON_ERROR), true, flags: JSON_THROW_ON_ERROR);
	}

	private function user(string $userId = 'alice'): IUser {
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn($userId);
		return $user;
	}

	private function file(int $id, string $path, string $mime = 'image/jpeg', ?Folder $parent = null, int $permissions = Constants::PERMISSION_ALL): File&Stub {
		$file = $this->createStub(File::class);
		$file->method('getId')->willReturn($id);
		$file->method('getPath')->willReturn(self::USER_ROOT . $path);
		$file->method('getName')->willReturn(basename($path));
		$file->method('getSize')->willReturn(1000 + $id);
		$file->method('getMTime')->willReturn(1_700_000_000 + $id);
		$file->method('getEtag')->willReturn("etag-$id");
		$file->method('getMimetype')->willReturn($mime);
		$file->method('getPermissions')->willReturn($permissions);
		$file->method('getParent')->willReturnCallback(fn (): Folder => $parent ?? $this->folder(dirname($path)));
		return $file;
	}

	/**
	 * A folder at `$path` below the user's files.
	 * @param ?\Closure(): Folder $parent the folder above, a new one at the parent path without it
	 */
	private function folder(string $path, bool $readable = true, string $mountType = '', int $permissions = Constants::PERMISSION_ALL, int $fileId = 1, ?\Closure $parent = null): Folder&Stub {
		$mount = $this->createStub(IMountPoint::class);
		$mount->method('getMountType')->willReturn($mountType);
		$folder = $this->createStub(Folder::class);
		$folder->method('getMountPoint')->willReturn($mount);
		$folder->method('getPermissions')->willReturn($permissions);
		$folder->method('getId')->willReturn($fileId);
		$folder->method('getOwner')->willReturn($this->user());
		$folder->method('getParent')->willReturnCallback(fn (): Folder => $parent !== null ? $parent() : $this->folder(dirname($path)));
		$folder->method('getStorage')->willReturn($this->createStub(IStorage::class));
		$absolute = rtrim(self::USER_ROOT . $path, '/');
		$folder->method('getPath')->willReturn($absolute);
		$folder->method('getName')->willReturn(basename($absolute));
		$folder->method('isReadable')->willReturn($readable);
		$folder->method('getRelativePath')->willReturnCallback(
			static fn (string $node): ?string => match (true) {
				$node === $absolute => '/',
				str_starts_with($node, $absolute . '/') => substr($node, strlen($absolute)),
				default => null,
			},
		);
		return $folder;
	}

	/**
	 * A root folder whose user folder resolves `$nodes` by their path below the user's files.
	 * @param array<string, \OCP\Files\Node|\Throwable> $nodes
	 */
	private function rootWith(array $nodes, string $userId = 'alice'): IRootFolder {
		$userFolder = $this->folder('');
		$userFolder->method('get')->willReturnCallback(
			static function (string $path) use ($nodes): \OCP\Files\Node {
				$key = '/' . trim($path, '/');
				if (!isset($nodes[$key])) {
					throw new \OCP\Files\NotFoundException($path);
				}
				if ($nodes[$key] instanceof \Throwable) {
					throw $nodes[$key];
				}
				return $nodes[$key];
			},
		);
		$byId = static fn (int $fileId): ?\OCP\Files\Node => array_values(array_filter($nodes, static fn ($node): bool => $node instanceof \OCP\Files\Node && $node->getId() === $fileId))[0] ?? null;
		$userFolder->method('getFirstNodeById')->willReturnCallback($byId);
		$userFolder->method('search')->willReturnCallback(self::fileIdSearch($byId));
		$root = $this->createStub(IRootFolder::class);
		$root->method('getUserFolder')->willReturnMap([[$userId, $userFolder]]);
		return $root;
	}

	/** A header backfill whose jobs go nowhere. */
	private function noBackfill(): RawHeaderBackfill {
		return new RawHeaderBackfill($this->createStub(IFilesMetadataManager::class), $this->createStub(IJobList::class), new SettingsService($this->createStub(IUserConfig::class)));
	}

	/** Metadata as Nextcloud's Photos app stores it, missing keys throw like the real one. */
	private function metadata(array $values): IFilesMetadata {
		$metadata = $this->createStub(IFilesMetadata::class);
		$lookup = static function (string $key) use ($values): mixed {
			if (!array_key_exists($key, $values)) {
				throw new FilesMetadataNotFoundException($key);
			}
			return $values[$key];
		};
		$metadata->method('hasKey')->willReturnCallback(static fn (string $key): bool => array_key_exists($key, $values));
		$metadata->method('getInt')->willReturnCallback($lookup);
		$metadata->method('getArray')->willReturnCallback($lookup);
		return $metadata;
	}

	/**
	 * The folder at `$path` with `$files` below it, listed in name order like the file cache, recording each listing in `$listed`.
	 * @param list<File> $files
	 * @param list<string> $unreadable folders the user may not read
	 * @param array<string, string> $mountTypes folders on another mount, by path, e.g. `shared`
	 */
	private function treeOf(array $files, string $path = '/Photos', array $unreadable = [], array $mountTypes = []): Folder {
		$children = [$path => []];
		foreach ($files as $file) {
			for ($dir = dirname($this->below($file)); !isset($children[$dir]); $dir = dirname($dir)) {
				$children[$dir] = [];
			}
		}
		$folders = [];
		foreach (array_keys($children) as $dir) {
			$folders[$dir] = $this->folder($dir, !in_array($dir, $unreadable, true), $mountTypes[$dir] ?? '', parent: function () use (&$folders, $dir): Folder {
				return $folders[dirname($dir)] ?? $this->folder(dirname($dir));
			});
		}
		foreach ($files as $file) {
			$children[dirname($this->below($file))][] = $file;
		}
		foreach ($folders as $dir => $folder) {
			if ($dir !== $path) {
				$children[dirname($dir)][] = $folder;
			}
		}
		foreach ($folders as $dir => $folder) {
			$listing = $children[$dir];
			usort($listing, static fn (Node $a, Node $b): int => strcmp($a->getName(), $b->getName()));
			$folder->method('getDirectoryListing')->willReturnCallback(function () use ($dir, $listing): array {
				$this->listed[] = $dir;
				return $listing;
			});
		}
		return $folders[$path];
	}

	private function below(Node $node): string {
		return substr($node->getPath(), strlen(self::USER_ROOT));
	}
}
