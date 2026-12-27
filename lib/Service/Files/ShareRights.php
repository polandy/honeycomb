<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Files;

use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\Storage\ISharedStorage;
use OCP\Share\IShare;

/** What the share a file comes from allows with its original; core checks this in its DAV layer only, not in `File::copy` or `fopen`. */
final class ShareRights {
	/** Whether the user may take the original out: always, but from a share whose sharer turned the download off. */
	public static function canDownload(File $file): bool {
		return self::shareOf($file)?->canDownload() ?? true;
	}

	/** Whether the user may see the content: without the download only while the admin allows viewing without it. */
	public static function canSeeContent(File $file): bool {
		return self::shareOf($file)?->canSeeContent() ?? true;
	}

	/** Whether the file may be copied into the folder: within one share the copy keeps its restrictions, as in core. */
	public static function canCopyInto(File $file, Folder $target): bool {
		return self::canDownload($file) || $file->getStorage()->getId() === $target->getStorage()->getId();
	}

	private static function shareOf(File $file): ?IShare {
		$storage = $file->getStorage();
		if (!$storage->instanceOfStorage(ISharedStorage::class)) {
			return null;
		}
		/** @var ISharedStorage $storage A wrapper passes the call on, so `instanceof` would miss it. */
		return $storage->getShare();
	}
}
