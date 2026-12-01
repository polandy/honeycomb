<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Folder;

use OCA\Honeycomb\Domain\FolderName;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Files\FolderExistsException;
use OCA\Honeycomb\Service\Files\FolderNotWritableException;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCP\Files\AlreadyExistsException;
use OCP\Files\InvalidPathException;
use OCP\Files\NotPermittedException;
use OCP\IUser;

/** Creates one folder below a folder of the user's files, for the target folder picker (ADR 0065). */
final class FolderCreator {
	public function __construct(
		private UserFolderResolver $folders,
	) {
	}

	/**
	 * The name and path of the new folder `$name` below the folder at `$parent`.
	 * @return array{name: string, path: string}
	 * @throws InvalidRequestException for a name that is not valid
	 * @throws \OCA\Honeycomb\Service\Files\FolderNotFoundException for a foreign, vanished or non-folder parent
	 * @throws \OCA\Honeycomb\Service\Files\FolderNotReadableException when the user may not read the parent
	 * @throws FolderNotWritableException when the user may not create folders in the parent
	 * @throws FolderExistsException when the parent holds a node of that name
	 */
	public function create(IUser $user, string $parent, string $name): array {
		FolderName::checked($name);
		$folder = $this->folders->folder($user, $parent);
		if (!$folder->isCreatable()) {
			throw new FolderNotWritableException($parent);
		}
		if ($folder->nodeExists($name)) {
			throw new FolderExistsException($name);
		}
		try {
			$created = $folder->newFolder($name);
		} catch (NotPermittedException $e) {
			throw new FolderNotWritableException($parent, 0, $e);
		} catch (AlreadyExistsException $e) {
			throw new FolderExistsException($name, 0, $e);
		} catch (InvalidPathException $e) {
			throw InvalidRequestException::because(Reason::BadValue, 'folder name', $e);
		}
		$path = $this->folders->userFolder($user)->getRelativePath($created->getPath());
		return ['name' => $created->getName(), 'path' => $path ?? throw new FolderNotWritableException($parent)];
	}
}
