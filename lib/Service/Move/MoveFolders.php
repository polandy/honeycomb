<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Move;

use OCP\Files\Folder;
use OCP\Files\Node;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;

/** Looks up the folders and nodes a move's target path names, below the user's folder. */
final class MoveFolders {
	/** @throws NotPermittedException */
	public static function existing(Folder $userFolder, string $path): ?Node {
		try {
			return $userFolder->get(ltrim($path, '/'));
		} catch (NotFoundException) {
			return null;
		}
	}

	/**
	 * The deepest existing folder on the path, or null when a file is in the way.
	 * @throws NotPermittedException
	 */
	public static function deepestFolder(Folder $userFolder, string $path): ?Folder {
		$folder = $userFolder;
		foreach (self::segments($path) as $name) {
			try {
				$node = $folder->get($name);
			} catch (NotFoundException) {
				return $folder;
			}
			if (!$node instanceof Folder) {
				return null;
			}
			$folder = $node;
		}
		return $folder;
	}

	/** @return list<string> the folder names of an absolute path */
	public static function segments(string $path): array {
		return array_values(array_filter(explode('/', $path), static fn (string $name): bool => $name !== ''));
	}
}
