<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Files;

use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\Storage\IStorage;

/** Asks a file's storage whether another program changed it behind Nextcloud's file cache, and rescans it (DELETE-001.21, XMP-002.15). */
final class StorageFreshness {
	/** Object storage answers its mtime from the file cache, which may lie before `storage_mtime` without any change. */
	private const string OBJECT_STORE = 'OC\Files\ObjectStore\ObjectStoreStorage';

	/**
	 * Whether the storage reports the file newer than the cache holds, or older, or has no cache entry for it.
	 * @throws \OCP\Files\StorageNotAvailableException|\OCP\Lock\LockedException when the storage cannot answer
	 */
	public function changedBehindCache(File $file): bool {
		$storage = $file->getStorage();
		$path = $file->getInternalPath();
		$entry = $storage->getCache()->get($path);
		return $entry === false || $this->changedSince($storage, $path, $entry->getStorageMTime());
	}

	/**
	 * Whether the storage reports the file at `$path` newer or older than `$storageMTime`, the time the file cache holds; asks the storage alone.
	 * @throws \OCP\Files\StorageNotAvailableException|\OCP\Lock\LockedException when the storage cannot answer
	 */
	public function changedSince(IStorage $storage, string $path, int $storageMTime): bool {
		if ($storage->hasUpdated($path, $storageMTime)) {
			return true;
		}
		if (self::isObjectStore($storage)) {
			return false;
		}
		$mtime = $storage->filemtime($path);
		return $mtime !== false && $mtime < $storageMTime;
	}

	/** @psalm-suppress ArgumentTypeCoercion the server's own class, which the OCP stubs leave out */
	private static function isObjectStore(IStorage $storage): bool {
		return $storage->instanceOfStorage(self::OBJECT_STORE);
	}

	/** Rescans the file from its storage and answers the ETag the file cache then holds, empty when the file is gone. */
	public function rescan(File $file): string {
		$storage = $file->getStorage();
		$path = $file->getInternalPath();
		$storage->getScanner()->scanFile($path);
		$entry = $storage->getCache()->get($path);
		return $entry === false ? '' : $entry->getEtag();
	}

	/** Whether the folder's storage holds a file of that name the file cache may not know; it is scanned into the cache when so. */
	public function foundOnStorage(Folder $folder, string $name): bool {
		$storage = $folder->getStorage();
		$path = $folder->getInternalPath() . '/' . $name;
		if (!$storage->file_exists($path)) {
			return false;
		}
		$storage->getScanner()->scanFile($path);
		return true;
	}
}
