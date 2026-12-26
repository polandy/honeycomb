<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\Store\LibraryFiles;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\LibraryRoot;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/** The candidate selection folders below the library roots, found by name, and any folder the user adds (SELFOLDERS-001). */
final readonly class Candidates implements CandidateFolders {
	private const string HOME = '/';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private UserFolderResolver $userFolders,
		private LibraryRoot $roots,
		private LibraryFiles $files,
		private SettingsService $settings,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * Every folder below the roots whose name makes it a candidate, by path, with its photo count.
	 * @return list<array{folderId: int, path: string, name: string, photos: int, kind: ?string}>
	 */
	#[\Override]
	public function candidates(IUser $user): array {
		$found = [];
		foreach ($this->found($user) as $folderId => [$path, $kind, $below]) {
			$found[] = $this->entry($folderId, $path, $kind, $below);
		}
		usort($found, static fn (array $a, array $b): int => FolderPathOrder::compare($a['path'], $b['path']));
		return $found;
	}

	#[\Override]
	public function paths(IUser $user): array {
		$paths = array_map(static fn (array $found): string => $found[0], $this->found($user));
		uasort($paths, FolderPathOrder::compare(...));
		return $paths;
	}

	/** @return array<int, array{string, string, list<int>}> the path, the kind and the folder ids at and below each candidate, by its id */
	private function found(IUser $user): array {
		$found = [];
		foreach ($this->rootPaths($user) as $root) {
			try {
				$folders = $this->files->folders($this->roots->own($user, $root));
			} catch (InvalidRequestException|FolderNotReadableException $skipped) {
				$this->logger->warning('A library root is left out of the selection-folder candidates.', ['root' => $root, 'exception' => $skipped]);
				continue;
			}
			foreach ($folders as $folder) {
				$kind = CandidateName::kind(basename($folder->path));
				if ($kind !== null && $folder->path !== '') {
					$found[$folder->fileId] = [rtrim(LibraryRoot::path($root), '/') . $folder->path, $kind, self::below($folders, $folder->path)];
				}
			}
		}
		return $found;
	}

	/**
	 * Any folder of the user's files, as the candidate list shows it.
	 * @return array{folderId: int, path: string, name: string, photos: int, kind: ?string}
	 * @throws InvalidRequestException with `bad-path` for a path that is no folder of the user
	 */
	#[\Override]
	public function folder(IUser $user, string $path): array {
		try {
			$folder = $this->userFolders->folder($user, '/' . trim($path, '/'));
		} catch (FolderNotFoundException) {
			throw InvalidRequestException::because(Reason::BadPath, 'no folder at that path');
		}
		$below = $this->files->folders($folder);
		$home = $this->userFolders->userFolder($user);
		$relative = (string)$home->getRelativePath($folder->getPath());
		return $this->entry($folder->getId(), $relative, CandidateName::kind(basename($relative)), array_map(static fn (LibraryFolder $f): int => $f->fileId, $below));
	}

	/** @return list<string> */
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
	 * The folder ids at `$path` and below it.
	 * @param list<LibraryFolder> $folders
	 * @return list<int>
	 */
	private static function below(array $folders, string $path): array {
		$ids = [];
		foreach ($folders as $folder) {
			if ($folder->path === $path || str_starts_with($folder->path, $path . '/')) {
				$ids[] = $folder->fileId;
			}
		}
		return $ids;
	}

	/**
	 * @param list<int> $folderIds
	 * @return array{folderId: int, path: string, name: string, photos: int, kind: ?string}
	 */
	private function entry(int $folderId, string $path, ?string $kind, array $folderIds): array {
		return ['folderId' => $folderId, 'path' => $path, 'name' => basename($path), 'photos' => count($this->files->hashFiles($folderIds)), 'kind' => $kind];
	}
}
