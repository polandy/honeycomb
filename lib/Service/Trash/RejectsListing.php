<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\Domain\Limits;
use OCA\Honeycomb\Domain\ListedFile;
use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\Domain\PictureGroups;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\Store\FlagStore;
use OCA\Honeycomb\Domain\Store\FolderDoneStore;
use OCA\Honeycomb\Domain\Store\LibraryFiles;
use OCA\Honeycomb\Domain\Store\ListedFiles;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\LibraryRoot;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Safety\OriginalsGuard;
use OCA\Honeycomb\Service\Safety\OriginalsProtectedException;
use OCP\Constants;
use OCP\Files\Folder;
use OCP\IUser;

/**
 * Lists the rejected pictures of a library scope, folder by folder, with whether each folder is shared, writable and done (DELETE-005.4–6; ADR 0090).
 * @psalm-type WireFile = array{fileId: int, name: string, size: int, etag: string}
 * @psalm-type RejectPicture = array{members: list<WireFile>, sidecars: list<WireFile>, keepRaw: bool}
 * @psalm-type RejectFolder = array{fileId: int, path: string, done: bool, shared: bool, writable: bool, pictures: list<RejectPicture>}
 */
final class RejectsListing {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private LibraryRoot $roots,
		private UserFolderResolver $folders,
		private LibraryFiles $library,
		private ListedFiles $listed,
		private FlagStore $flags,
		private FolderDoneStore $done,
		private UserShares $shares,
		private OriginalsGuard $originals,
		private int $cap = Limits::PICTURES,
	) {
	}

	/**
	 * The folders of the scope with rejected pictures, in path order, up to the cap.
	 * @param string $folder a path of the user's files inside the root; empty for the whole root
	 * @return array{folders: list<RejectFolder>, truncated: bool}
	 * @throws OriginalsProtectedException while the admin protects the originals
	 * @throws InvalidRequestException with `bad-path` for a root not of the user's own files or a folder outside it
	 * @throws FolderNotReadableException when the user may not read the root
	 * @throws \OCP\DB\Exception when the database fails
	 */
	public function list(IUser $user, string $root, string $folder, bool $subfolders): array {
		$this->originals->refuse();
		$rootFolder = $this->roots->own($user, $root);
		$rootPath = LibraryRoot::path($root);
		$scope = $folder === '' ? $rootPath : '/' . trim($folder, '/');
		if ($scope !== $rootPath && !str_starts_with($scope, self::below($rootPath))) {
			throw InvalidRequestException::because(Reason::BadPath, 'folder must be inside the root');
		}
		$withBelow = $subfolders || $folder === '';
		$paths = [];
		foreach ($this->library->folders($rootFolder) as $libraryFolder) {
			$path = self::userPath($rootPath, $libraryFolder);
			if ($path === $scope || ($withBelow && str_starts_with($path, self::below($scope)))) {
				$paths[$libraryFolder->fileId] = $path;
			}
		}
		// Only folders with a rejected file are read, so the walk scales with the rejects, not the library.
		$paths = $paths === [] ? [] : array_intersect_key($paths, array_flip($this->library->rejectedFolders(array_keys($paths))));
		asort($paths, SORT_STRING);
		$done = $paths === [] ? [] : $this->done->find(array_keys($paths));
		$userFolder = $this->folders->userFolder($user);
		$left = $this->cap;
		$found = [];
		foreach ($paths as $fileId => $path) {
			$node = $this->node($user, $path);
			$pictures = $node === null ? [] : $this->rejectedPictures($userFolder, $node);
			if (count($pictures) > $left) {
				$pictures = array_slice($pictures, 0, $left);
				$left = -1;
			} else {
				$left -= count($pictures);
			}
			if ($node !== null && $pictures !== []) {
				$found[] = ['fileId' => $fileId, 'path' => $path, 'node' => $node, 'pictures' => $pictures];
			}
			if ($left < 0) {
				break;
			}
		}
		if ($found === []) {
			return ['folders' => [], 'truncated' => $left < 0];
		}
		// Read after the folders, so a share made meanwhile counts.
		$shares = $this->shares->of($user->getUID(), $userFolder);
		$folders = array_map(static fn (array $folder): array => [
			'fileId' => $folder['fileId'],
			'path' => $folder['path'],
			'done' => isset($done[$folder['fileId']]),
			'shared' => $shares->isShared($folder['node']),
			'writable' => ($folder['node']->getPermissions() & Constants::PERMISSION_DELETE) !== 0,
			'pictures' => $folder['pictures'],
		], $found);
		return ['folders' => $folders, 'truncated' => $left < 0];
	}

	/** The folder at `$path`, or null when it vanished or became unreadable since the scan. */
	private function node(IUser $user, string $path): ?Folder {
		try {
			return $this->folders->folder($user, $path);
		} catch (FolderNotFoundException|FolderNotReadableException) {
			return null;
		}
	}

	/**
	 * The pictures of the folder whose members are all rejected, paired by default in their own folder.
	 * @return list<RejectPicture>
	 * @throws \OCP\DB\Exception
	 */
	private function rejectedPictures(Folder $userFolder, Folder $folder): array {
		$files = [];
		foreach ($this->listed->pages($userFolder, $folder, false, []) as $page) {
			array_push($files, ...$page);
		}
		if ($files === []) {
			return [];
		}
		$rows = $this->flags->find(array_map(static fn (ListedFile $file): int => $file->fileId, $files));
		$pictures = [];
		foreach (PictureGroups::of(array_map(static fn (ListedFile $file): string => $file->path, $files), PairingExtensions::defaults(), null) as $picture) {
			$members = array_map(static fn (int $key): ListedFile => $files[$key], $picture['members']);
			if (TrashExpectation::Rejected->holds(array_map(static fn (ListedFile $file) => $rows[$file->fileId] ?? null, $members))) {
				$pictures[] = [
					'members' => array_map(self::wire(...), $members),
					'sidecars' => array_map(static fn (int $key): array => self::wire($files[$key]), $picture['sidecars']),
					'keepRaw' => array_filter($members, static fn (ListedFile $file): bool => ($rows[$file->fileId] ?? null)?->keepRaw === true) !== [],
				];
			}
		}
		return $pictures;
	}

	/** @return WireFile */
	private static function wire(ListedFile $file): array {
		return ['fileId' => $file->fileId, 'name' => $file->name(), 'size' => $file->size, 'etag' => $file->etag];
	}

	private static function userPath(string $rootPath, LibraryFolder $folder): string {
		return $rootPath === '/' ? ($folder->path === '' ? '/' : $folder->path) : $rootPath . $folder->path;
	}

	/** The prefix of every path below `$path`. */
	private static function below(string $path): string {
		return rtrim($path, '/') . '/';
	}
}
