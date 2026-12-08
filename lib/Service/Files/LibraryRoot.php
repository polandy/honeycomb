<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Files;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCP\Files\Folder;
use OCP\IUser;

/** Resolves a library root: a folder of the user's own storage (ADR 0049). */
final class LibraryRoot {
	private const string OWN_MOUNT = '';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private UserFolderResolver $folders,
	) {
	}

	/**
	 * The root folder, rechecked: a folder of the user's own storage.
	 * @throws InvalidRequestException with `bad-path` for a missing folder or one on another storage
	 * @throws FolderNotReadableException
	 */
	public function own(IUser $user, string $root): Folder {
		try {
			$folder = $this->folders->folder($user, self::path($root));
		} catch (FolderNotFoundException) {
			throw InvalidRequestException::because(Reason::BadPath, 'root must be a folder of your own files');
		}
		if ($folder->getMountPoint()->getMountType() !== self::OWN_MOUNT) {
			throw InvalidRequestException::because(Reason::BadPath, 'root must be a folder of your own files');
		}
		return $folder;
	}

	/** The root as `/Photos`, `/` for the user folder. */
	public static function path(string $root): string {
		return '/' . trim($root, '/');
	}
}
