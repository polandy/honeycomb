<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Honeycomb\Domain\TrashedFile;
use OCP\Constants;
use OCP\Files\Folder;
use OCP\Files\NotFoundException;

/** Whether a trashed item can come back to its original path: in the trash bin, its place free, its parent there and writable (ADR 0091, ADR 0118). */
final class RestorePlace {
	/** Why the item cannot come back to its original path, or null when it can. */
	public static function check(Folder $userFolder, ?TrashedFile $item): ?RestoreResult {
		if ($item === null) {
			return RestoreResult::NotInTrash;
		}
		if (self::exists($userFolder, $item->originalPath)) {
			return RestoreResult::Conflict;
		}
		$parentPath = dirname($item->originalPath);
		try {
			$parent = $parentPath === '/' ? $userFolder : $userFolder->get($parentPath);
		} catch (NotFoundException) {
			return RestoreResult::FolderGone;
		}
		if (!$parent instanceof Folder) {
			return RestoreResult::FolderGone;
		}
		return ($parent->getPermissions() & Constants::PERMISSION_CREATE) === 0 ? RestoreResult::NotPermitted : null;
	}

	private static function exists(Folder $userFolder, string $path): bool {
		try {
			$userFolder->get($path);
			return true;
		} catch (NotFoundException) {
			return false;
		}
	}
}
