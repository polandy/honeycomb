<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\Store\ExistingFiles;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCA\Honeycomb\Service\Trash\TrashResult;
use OCP\App\IAppManager;
use OCP\Files\Folder;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\IUser;
use OCP\Lock\LockedException;
use Psr\Log\LoggerInterface;

/** Reads and trashes the user's folders through `OCP\Files`; what it cannot read counts as gone (SELFOLDERS-006). */
final readonly class NodeFolderTrasher implements FolderTrasher {
	private const string TRASH_BIN_APP = 'files_trashbin';
	// A class name of another app's storage, not part of OCP, so named, not imported.
	private const string TRASH_BIN_STORAGE = 'OCA\Files_Trashbin\Storage';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private UserPhotos $photos,
		private IAppManager $apps,
		private TrashNameSpacing $spacing,
		private LoggerInterface $logger,
		private ExistingFiles $files,
	) {
	}

	#[\Override]
	public function isEmpty(IUser $user, int $folderId): ?bool {
		try {
			$folder = $this->folder($user, $folderId);
			// The listing leaves out what advanced permissions deny the user; the file cache does not.
			return $folder === null ? null : $folder->getDirectoryListing() === [] && !$this->files->holdsAny($folderId);
		} catch (\Throwable $failure) {
			$this->logger->warning('A selection folder could not be read.', ['folderId' => $folderId, 'exception' => $failure]);
			return null;
		}
	}

	/** @psalm-suppress ArgumentTypeCoercion The storage class belongs to another app, which psalm does not load. */
	#[\Override]
	public function trash(IUser $user, int $folderId): TrashResult {
		try {
			$folder = $this->folder($user, $folderId);
			if ($folder === null) {
				return TrashResult::NotFound;
			}
			if (!$this->apps->isEnabledForUser(self::TRASH_BIN_APP, $user) || !$folder->getStorage()->instanceOfStorage(self::TRASH_BIN_STORAGE)) {
				return TrashResult::NoTrashBin;
			}
			$this->spacing->trash($user->getUID(), $folder, $folder->delete(...));
			return TrashResult::Trashed;
		} catch (NotPermittedException) {
			return TrashResult::NotPermitted;
		} catch (LockedException) {
			return TrashResult::Locked;
		} catch (NotFoundException) {
			return TrashResult::NotFound;
		} catch (\Throwable $failure) {
			$this->logger->error('A selection folder could not be moved to the trash bin.', ['folderId' => $folderId, 'exception' => $failure]);
			return TrashResult::Failed;
		}
	}

	/** The user's folder with the id; null when there is none below the user's files. */
	private function folder(IUser $user, int $folderId): ?Folder {
		$home = $this->photos->userFolder($user);
		$node = $home->getFirstNodeById($folderId);
		return $node instanceof Folder && $home->getRelativePath($node->getPath()) !== null && $node->getId() !== $home->getId() ? $node : null;
	}
}
