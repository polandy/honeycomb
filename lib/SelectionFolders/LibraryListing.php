<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\Domain\PictureGroups;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\Store\LibraryFiles;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\LibraryRoot;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCP\Files\Folder;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/** Lists the copies and the library from the file cache, through the shared library reader (FOLDERS-004, DUPLICATES-001). */
final readonly class LibraryListing implements ScanListing {
	private const string HOME = '/';
	private const string RAW_ROLE = 'raw';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private UserFolderResolver $userFolders,
		private LibraryRoot $roots,
		private LibraryFiles $files,
		private SettingsService $settings,
		private LoggerInterface $logger,
	) {
	}

	#[\Override]
	public function folders(IUser $user, array $folderIds): array {
		$home = $this->userFolders->userFolder($user);
		$paths = [];
		foreach ($folderIds as $folderId) {
			$node = $home->getFirstNodeById($folderId);
			if (!$node instanceof Folder) {
				throw InvalidRequestException::because(Reason::BadFileId, "no folder $folderId");
			}
			$paths[$folderId] = (string)$home->getRelativePath($node->getPath());
		}
		return $paths;
	}

	#[\Override]
	public function copies(IUser $user, array $folders): CopyListing {
		$extensions = $this->settings->pairing($user->getUID());
		$rows = [];
		$folderIds = [];
		foreach ($folders as $folderId => $path) {
			$below = $this->files->folders($this->userFolders->folder($user, $path));
			array_push($folderIds, ...array_map(static fn (LibraryFolder $folder): int => $folder->fileId, $below));
			array_push($rows, ...$this->rows($below, $path, FileRow::COPY, $folderId, $extensions));
		}
		return new CopyListing($rows, array_values(array_unique($folderIds)));
	}

	#[\Override]
	public function library(IUser $user, array $excludedFolderIds): array {
		$excluded = array_flip($excludedFolderIds);
		$extensions = $this->settings->pairing($user->getUID());
		$rows = [];
		foreach ($this->rootPaths($user) as $root) {
			try {
				$below = $this->files->folders($this->roots->own($user, $root));
			} catch (InvalidRequestException|FolderNotReadableException $skipped) {
				$this->logger->warning('A library root is left out of the selection-folders scan.', ['root' => $root, 'exception' => $skipped]);
				continue;
			}
			$kept = array_values(array_filter($below, static fn (LibraryFolder $folder): bool => !isset($excluded[$folder->fileId])));
			foreach ($this->rows($kept, LibraryRoot::path($root), FileRow::LIBRARY, null, $extensions) as $row) {
				$rows[$row->fileId] = $row;
			}
		}
		return array_values($rows);
	}

	/** @return list<string> the user's library roots, the home folder without any */
	private function rootPaths(IUser $user): array {
		/** @var mixed $roots */
		$roots = $this->settings->get($user)->libraryRoots ?? [];
		$paths = [];
		/** @var mixed $root */
		foreach (is_array($roots) ? $roots : [] as $root) {
			if (is_string($root)) {
				$paths[] = $root;
			}
		}
		return $paths === [] ? [self::HOME] : $paths;
	}

	/**
	 * The photo files and sidecars of the folders, grouped into pictures (LISTING-002).
	 * @param list<LibraryFolder> $folders
	 * @return list<FileRow>
	 */
	private function rows(array $folders, string $base, string $kind, ?int $selectionFolder, PairingExtensions $extensions): array {
		$folderPaths = [];
		foreach ($folders as $folder) {
			$folderPaths[$folder->fileId] = rtrim($base, '/') . $folder->path;
		}
		$ids = array_keys($folderPaths);
		$entries = [];
		$photos = $this->files->hashFiles($ids);
		foreach ([...$photos, ...$this->files->sidecarFiles($ids)] as $file) {
			$entries[$file['fileId']] = ['path' => $folderPaths[$file['parent']] . '/' . $file['name'], ...$file];
		}
		$rows = [];
		$grouped = [];
		foreach (PictureGroups::of(array_map(static fn (array $entry): string => $entry['path'], $entries), $extensions, null) as $picture) {
			$roles = [];
			foreach ($picture['members'] as $member) {
				$roles[$member] = $extensions->roleOf(strtolower(pathinfo($entries[$member]['path'], PATHINFO_EXTENSION))) === self::RAW_ROLE ? FileRow::RAW : FileRow::RENDERED;
			}
			$pictureId = array_search(FileRow::RENDERED, $roles, true);
			$pictureId = $pictureId === false ? $picture['members'][0] : $pictureId;
			foreach ([...$picture['members'], ...$picture['sidecars']] as $member) {
				$grouped[$member] = true;
				$entry = $entries[$member];
				$rows[] = FileRow::listed($member, $kind, $pictureId, $selectionFolder, $entry['path'], $entry['size'], $entry['etag'], $roles[$member] ?? FileRow::SIDECAR);
			}
		}
		foreach ($photos as $file) {
			if (!isset($grouped[$file['fileId']])) {
				$rows[] = FileRow::listed($file['fileId'], $kind, $file['fileId'], $selectionFolder, $entries[$file['fileId']]['path'], $file['size'], $file['etag'], FileRow::RENDERED);
			}
		}
		return $rows;
	}
}
