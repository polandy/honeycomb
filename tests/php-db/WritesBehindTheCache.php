<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCP\Files\File;
use OCP\Files\Folder;

/** Changes files with plain PHP in the data directory, as another program on the storage would, so Nextcloud's file cache misses it. */
trait WritesBehindTheCache {
	/** Writes the bytes and moves the mtime by `$shift` seconds from the one the file cache holds. */
	private function writeOnDisk(File $file, string $bytes, int $shift): void {
		$entry = $file->getStorage()->getCache()->get($file->getInternalPath());
		$this->assertNotFalse($entry);
		$path = $this->localPath($file);
		/** @psalm-suppress ForbiddenCode Behind the file cache on purpose, the case under test. */
		$written = file_put_contents($path, $bytes);
		$this->assertNotFalse($written);
		touch($path, $entry->getStorageMTime() + $shift);
		clearstatcache(true, $path);
	}

	/** Creates a file of that name in the folder. */
	private function createOnDisk(Folder $folder, string $name, string $bytes): void {
		/** @psalm-suppress ForbiddenCode Behind the file cache on purpose, the case under test. */
		$written = file_put_contents($this->localPath($folder) . '/' . $name, $bytes);
		$this->assertNotFalse($written);
	}

	private function deleteOnDisk(File $file): void {
		/** @psalm-suppress ForbiddenCode Behind the file cache on purpose, the case under test. */
		$deleted = unlink($this->localPath($file));
		$this->assertTrue($deleted);
	}

	private function bytesOnDisk(File|Folder $node, string $name = ''): string|false {
		/** @psalm-suppress ForbiddenCode Behind the file cache on purpose, the case under test. */
		$bytes = file_get_contents($this->localPath($node) . ($name === '' ? '' : '/' . $name));
		return $bytes;
	}

	private function localPath(File|Folder $node): string {
		$path = $node->getStorage()->getLocalFile($node->getInternalPath());
		$this->assertIsString($path);
		return $path;
	}
}
