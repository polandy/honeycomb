<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Folder;

use OCA\Honeycomb\Domain\LibraryRootPaths;
use OCA\Honeycomb\Domain\Store\TrashBinItems;
use OCA\Honeycomb\Domain\TrashedFile;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Service\Trash\RestorePlace;
use OCA\Honeycomb\Service\Trash\RestoreResult;
use OCA\Honeycomb\Service\Trash\TrashBinDisabledException;
use OCA\Honeycomb\Service\Trash\TrashBinGuard;
use OCA\Honeycomb\Service\Trash\TrashNameSpacing;
use OCP\App\IAppManager;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\NotPermittedException;
use OCP\IUser;
use OCP\Lock\LockedException;
use Psr\Log\LoggerInterface;

/** *Delete folder…*: moves one folder of the user to the trash bin with one delete after checking it again, and brings it back (DELETE-007, ADR 0118). */
final readonly class FolderTrash {
	private const string TRASH_BIN_APP = 'files_trashbin';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private UserFolderResolver $folders,
		private SettingsService $settings,
		private OriginalsGuard $originals,
		private TrashBinGuard $trashBin,
		private TrashNameSpacing $spacing,
		private IAppManager $apps,
		private TrashBinItems $trashItems,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * Moves the folder to the trash bin, never for good; a refusal touches nothing.
	 * @throws OriginalsProtectedException while the admin protects the originals
	 */
	public function trash(IUser $user, int $folderId): FolderTrashAnswer {
		$this->originals->refuse();
		$home = $this->folders->userFolder($user);
		$folder = self::folderOf($home, $folderId);
		$refusal = $folder === null ? FolderTrashOutcome::NotFound : $this->refusal($user, $home, $folder);
		if ($refusal !== null || $folder === null) {
			return new FolderTrashAnswer($refusal ?? FolderTrashOutcome::NotFound);
		}
		$before = count(self::files($home, $folder));
		$failure = null;
		try {
			$this->spacing->trash($user->getUID(), $folder, $folder->delete(...));
		} catch (NotPermittedException) {
			$failure = FolderTrashOutcome::NotPermitted;
		} catch (LockedException) {
			$failure = FolderTrashOutcome::Locked;
		}
		$left = self::folderOf($home, $folderId);
		if ($left === null) {
			return new FolderTrashAnswer(FolderTrashOutcome::Trashed);
		}
		$stayed = self::files($home, $left);
		if ($failure !== null && count($stayed) === $before) {
			return new FolderTrashAnswer($failure);
		}
		$this->logger->warning('A folder was moved to the trash bin only in part.', ['folderId' => $folderId, 'stayed' => count($stayed)]);
		return new FolderTrashAnswer(FolderTrashOutcome::Partial, $stayed === [] ? [(string)$home->getRelativePath($left->getPath())] : $stayed);
	}

	/**
	 * Brings the folder back from the trash bin to its place.
	 * @throws OriginalsProtectedException while the admin protects the originals
	 */
	public function restore(IUser $user, int $folderId): RestoreResult {
		$this->originals->refuse();
		try {
			$items = $this->trashItems->find($user, [$folderId]);
		} catch (TrashBinDisabledException) {
			return RestoreResult::NotInTrash;
		}
		usort($items, static fn (TrashedFile $a, TrashedFile $b): int => $b->deletedAt <=> $a->deletedAt);
		$item = $items[0] ?? null;
		$refusal = RestorePlace::check($this->folders->userFolder($user), $item);
		if ($refusal !== null || $item === null) {
			return $refusal ?? RestoreResult::NotInTrash;
		}
		try {
			$this->trashItems->restore($user, $item);
		} catch (NotPermittedException) {
			return RestoreResult::NotPermitted;
		} catch (\Exception $failure) {
			$this->logger->warning('Restoring a folder from the trash bin failed.', ['folderId' => $folderId, 'exception' => $failure]);
			return RestoreResult::Failed;
		}
		return RestoreResult::Restored;
	}

	/** Why the folder must stay, checked in the order of ADR 0118; null when it may go. */
	private function refusal(IUser $user, Folder $home, Folder $folder): ?FolderTrashOutcome {
		if ($folder->isShared()) {
			return FolderTrashOutcome::SharedWithYou;
		}
		if ($this->holdsRoot($user, (string)$home->getRelativePath($folder->getPath()))) {
			return FolderTrashOutcome::LibraryRoot;
		}
		if (!$folder->isDeletable()) {
			return FolderTrashOutcome::NotPermitted;
		}
		if (!$this->apps->isEnabledForUser(self::TRASH_BIN_APP, $user) || $this->trashBin->refusal($user->getUID(), $folder) !== null) {
			return FolderTrashOutcome::NoTrashBin;
		}
		return null;
	}

	/** Whether the path is a library root of the user or lies above one. */
	private function holdsRoot(IUser $user, string $path): bool {
		/** @var mixed $roots */
		$roots = $this->settings->get($user)->libraryRoots ?? [];
		$folder = LibraryRootPaths::normalize($path);
		/** @var mixed $root */
		foreach (is_array($roots) ? $roots : [] as $root) {
			if (is_string($root) && LibraryRootPaths::isInside(LibraryRootPaths::normalize($root), $folder)) {
				return true;
			}
		}
		return false;
	}

	/** The folder with the id below the user's files, never the user root; null when there is none. */
	private static function folderOf(Folder $home, int $folderId): ?Folder {
		$node = $home->getFirstNodeById($folderId);
		return $node instanceof Folder && $node->getId() !== $home->getId() && $home->getRelativePath($node->getPath()) !== null ? $node : null;
	}

	/**
	 * The paths below the user's files of every file in the folder and its subfolders.
	 * @return list<string>
	 */
	private static function files(Folder $home, Folder $folder): array {
		$paths = [];
		foreach ($folder->getDirectoryListing() as $node) {
			if ($node instanceof Folder) {
				array_push($paths, ...self::files($home, $node));
			} elseif ($node instanceof File) {
				$paths[] = (string)$home->getRelativePath($node->getPath());
			}
		}
		return $paths;
	}
}
