<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\Db\SubtreeExactness;
use OCP\Constants;
use OCP\Files\Folder;
use OCP\Files\Storage\IStorage;

/** A real folder seen through a Team folder's advanced permissions, which the test image has no app for. */
trait AclFolder {
	/**
	 * `$folder` on a storage that answers `$rules` by path below it, and every right for any other path, so also below a denied folder.
	 * @param array<string, int> $rules
	 */
	private function behindAcl(Folder $folder, array $rules): Folder {
		$internal = $folder->getInternalPath();
		$byPath = [];
		foreach ($rules as $path => $permissions) {
			$byPath[rtrim("$internal/$path", '/')] = $permissions;
		}
		$storage = $this->createStub(IStorage::class);
		$storage->method('instanceOfStorage')->willReturnCallback(static fn (string $class): bool => $class === SubtreeExactness::ACL_STORAGE);
		$storage->method('getPermissions')->willReturnCallback(static fn (string $path): int => $byPath[$path] ?? Constants::PERMISSION_ALL);
		$storage->method('getScanner')->willReturn($folder->getStorage()->getScanner());
		$behind = $this->createStub(Folder::class);
		$behind->method('getId')->willReturn($folder->getId());
		$behind->method('getPath')->willReturn($folder->getPath());
		$behind->method('getInternalPath')->willReturn($internal);
		$behind->method('isReadable')->willReturn(true);
		$behind->method('getStorage')->willReturn($storage);
		return $behind;
	}
}
