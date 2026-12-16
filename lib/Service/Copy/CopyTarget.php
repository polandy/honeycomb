<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Copy;

use OCA\Honeycomb\Domain\Copy\CopyJob;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCP\Files\Folder;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;

/** The folder a copy goes into, looked up by path in the user's files at the start and again at every photo (MOVE-006). */
final class CopyTarget {
	/**
	 * The folder at `$path`, a path of the user's files with a leading `/`.
	 * @throws FolderNotFoundException when it does not exist or is a file
	 * @throws FolderNotReadableException when the user may not read it
	 */
	public static function resolve(Folder $userFolder, string $path): Folder {
		$relative = trim($path, '/');
		try {
			$node = $relative === '' ? $userFolder : $userFolder->get($relative);
		} catch (NotFoundException) {
			throw new FolderNotFoundException($path);
		} catch (NotPermittedException) {
			throw new FolderNotReadableException($path);
		}
		if (!$node instanceof Folder) {
			throw new FolderNotFoundException($path);
		}
		if (!$node->isReadable()) {
			throw new FolderNotReadableException($path);
		}
		return $node;
	}

	/** The job's folder at a photo's turn: the same file id at the same path, still open to create in; null once it is gone (MOVE-006.22). */
	public static function atTurn(Folder $userFolder, CopyJob $job): ?Folder {
		try {
			$folder = self::resolve($userFolder, $job->target);
		} catch (FolderNotFoundException|FolderNotReadableException) {
			return null;
		}
		return $folder->getId() === $job->targetId && $folder->isCreatable() ? $folder : null;
	}
}
