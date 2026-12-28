<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCP\Files\Cache\IScanner;
use OCP\Files\Storage\ISharedStorage;
use OCP\Files\Storage\IStorage;
use OCP\Share\IShare;

/** Stubs of the storage a file lies on: the user's own, or one another user shares with them. */
trait SharedStorages {
	/** The user's own storage, which is no share. */
	private function ownStorage(string $id = 'home::alice'): IStorage {
		$storage = $this->createStub(IStorage::class);
		$storage->method('getId')->willReturn($id);
		$storage->method('getScanner')->willReturn($this->createStub(IScanner::class));
		$storage->method('instanceOfStorage')->willReturn(false);
		return $storage;
	}

	/** The storage of a received share whose sharer allows the download or not; without it the admin may still allow viewing. */
	private function sharedStorage(bool $download, bool $view = true, string $id = 'shared::/Shared'): ISharedStorage {
		$share = $this->createStub(IShare::class);
		$share->method('canDownload')->willReturn($download);
		$share->method('canSeeContent')->willReturn($download || $view);
		$storage = $this->createStub(ISharedStorage::class);
		$storage->method('getId')->willReturn($id);
		$storage->method('getScanner')->willReturn($this->createStub(IScanner::class));
		$storage->method('instanceOfStorage')->willReturnCallback(static fn (string $class): bool => $class === ISharedStorage::class);
		$storage->method('getShare')->willReturn($share);
		return $storage;
	}
}
