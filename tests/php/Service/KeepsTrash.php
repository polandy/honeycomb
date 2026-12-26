<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Service\Trash\TrashBinArrival;
use OCP\Files\Cache\ICacheEntry;
use OCP\Files\Cache\IFileAccess;

/** A trash bin that takes every deleted file but those a test names, which Nextcloud then deleted for good without an error. */
trait KeepsTrash {
	/** @var list<int> file ids whose delete ends in no trash bin */
	private array $notKept = [];

	private function trashArrival(): TrashBinArrival {
		$files = $this->createStub(IFileAccess::class);
		$files->method('getByFileId')->willReturnCallback(fn (int $fileId): ?ICacheEntry => in_array($fileId, $this->notKept, true) ? null : $this->createStub(ICacheEntry::class));
		return new TrashBinArrival($files);
	}
}
