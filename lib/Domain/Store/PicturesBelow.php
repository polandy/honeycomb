<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\Domain\PictureCount;
use OCP\Files\Folder;

/** Counts the pictures and orphaned sidecars below a folder from Nextcloud's file cache, without a walk (ADR 0011). */
interface PicturesBelow {
	/**
	 * The pictures and orphaned sidecars in and below `$folder`, hidden ones left out, and whether the cache may miss some; null for an unknown folder.
	 * @throws \OCP\DB\Exception when the database fails
	 */
	public function count(Folder $folder, PairingExtensions $extensions): ?PictureCount;

	/**
	 * The counts of `$children` of `$parent` by file id from one read for all of them; a child the file cache does not know has none.
	 * @param list<Folder> $children
	 * @return array<int, PictureCount>
	 * @throws \OCP\DB\Exception when the database fails
	 */
	public function countEach(Folder $parent, array $children, PairingExtensions $extensions): array;
}
