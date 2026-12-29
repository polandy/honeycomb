<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Files;

use OCP\EventDispatcher\IEventDispatcher;
use OCP\Files\Events\Node\BeforeNodeReadEvent;
use OCP\Files\File;

/** Reads small files from their storage without Nextcloud's file locks, which cost a request of many files 15 queries each (ADR 0017, amendment 2026-12-29). */
final class UnlockedRead {
	public function __construct(
		private StorageFreshness $freshness,
		private IEventDispatcher $events,
	) {
	}

	/**
	 * The file's bytes, or null when they may not be the version the file cache holds: changed behind it, or written while they were read.
	 * @param int $storageMTime the storage's time of that version
	 * @throws \OCP\Files\StorageNotAvailableException|\OCP\Lock\LockedException when the storage cannot answer
	 */
	public function bytes(File $file, int $storageMTime): ?string {
		$storage = $file->getStorage();
		// A node from a search names its internal path from the searched folder, not from its storage.
		$path = $file->getMountPoint()->getInternalPath($file->getPath());
		if ($this->freshness->changedSince($storage, $path, $storageMTime)) {
			return null;
		}
		$bytes = $storage->file_get_contents($path);
		if ($bytes === false || strlen($bytes) !== $file->getSize() || $this->freshness->changedSince($storage, $path, $storageMTime)) {
			return null;
		}
		// The audit log and other apps hear of the read, as they do from core's own.
		$this->events->dispatchTyped(new BeforeNodeReadEvent($file));
		return $bytes;
	}
}
