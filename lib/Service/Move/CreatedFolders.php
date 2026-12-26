<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Move;

use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCP\DB\Exception as DbException;
use OCP\Files\AlreadyExistsException;
use OCP\Files\Folder;
use OCP\Files\GenericFileException;
use OCP\Files\InvalidPathException;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\Files\StorageNotAvailableException;
use OCP\Lock\LockedException;
use Psr\Log\LoggerInterface;

/** Creates the folders a move's targets need and remembers them, so a failed move can remove those it made (MOVE-002.4). */
final class CreatedFolders {
	/** @var list<Folder> in the order they were created */
	private array $created = [];

	public function __construct(
		private readonly string $userId,
		private readonly TrashNameSpacing $spacing,
		private readonly LoggerInterface $logger,
	) {
	}

	/** The folder at `$path` below `$userFolder`, each missing folder on the way created. */
	public function ensure(Folder $userFolder, string $path): Folder {
		$folder = $userFolder;
		foreach (MoveFolders::segments($path) as $name) {
			$folder = $this->subfolder($folder, $name);
		}
		return $folder;
	}

	/** Removes the created folders, deepest first; one that still holds a file stays. */
	public function removeEmpty(): void {
		foreach (array_reverse($this->created) as $folder) {
			try {
				if ($folder->getDirectoryListing() === []) {
					$this->spacing->trash($this->userId, $folder, $folder->delete(...));
				}
			} catch (GenericFileException|InvalidPathException|StorageNotAvailableException|NotPermittedException|LockedException|NotFoundException|DbException $e) {
				$this->logger->warning('A folder the move created could not be removed', ['exception' => $e]);
			}
		}
	}

	private function subfolder(Folder $folder, string $name): Folder {
		try {
			$node = $folder->get($name);
		} catch (NotFoundException) {
			return $this->created[] = $folder->newFolder($name);
		}
		return $node instanceof Folder ? $node : throw new AlreadyExistsException("$name is not a folder");
	}
}
