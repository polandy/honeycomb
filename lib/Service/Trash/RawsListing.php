<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\FolderDone;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\Domain\Limits;
use OCA\Honeycomb\Domain\ListedFile;
use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\RemovableRaws;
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
 * Lists the pairs of the done folders of a library scope whose RAWs are still to decide, folder by folder, with whether each folder is shared and writable (DELETE-006.4–6; ADR 0115).
 * @psalm-type WireFile = array{fileId: int, name: string, size: int, etag: string}
 * @psalm-type RawPicture = array{raw: WireFile, rendered: WireFile, sidecars: list<WireFile>, keepRaw: bool, flag: string}
 * @psalm-type RawFolder = array{fileId: int, path: string, shared: bool, writable: bool, pictures: list<RawPicture>}
 */
final class RawsListing {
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
	 * The done folders of the scope without kept RAWs that hold a RAW to remove, in path order, with their pairs marked *Keep RAW* too, up to the cap.
	 * @param string $folder a path of the user's files inside the root; empty for the whole root
	 * @return array{folders: list<RawFolder>, truncated: bool}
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
		// Only done folders whose RAWs are not kept are read, so the walk scales with them, not the library.
		$done = $paths === [] ? [] : array_filter($this->done->find(array_keys($paths)), static fn (FolderDone $done): bool => $done->rawsKeptAt === null);
		$paths = array_intersect_key($paths, $done);
		asort($paths, SORT_STRING);
		$userFolder = $this->folders->userFolder($user);
		$left = $this->cap;
		$found = [];
		foreach ($paths as $fileId => $path) {
			$node = $this->node($user, $path);
			$pictures = $node === null ? [] : $this->rawPictures($userFolder, $node);
			if (count($pictures) > $left) {
				$pictures = array_slice($pictures, 0, $left);
				$left = -1;
			} else {
				$left -= count($pictures);
			}
			if ($node !== null && array_filter($pictures, static fn (array $picture): bool => !$picture['keepRaw']) !== []) {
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
	 * The pairs of the folder that are not rejected, paired by default in their own folder (DELETE-006.4).
	 * @return list<RawPicture>
	 * @throws \OCP\DB\Exception
	 */
	private function rawPictures(Folder $userFolder, Folder $folder): array {
		$files = [];
		foreach ($this->listed->pages($userFolder, $folder, false, []) as $page) {
			array_push($files, ...$page);
		}
		if ($files === []) {
			return [];
		}
		$rows = $this->flags->find(array_map(static fn (ListedFile $file): int => $file->fileId, $files));
		$fileRows = array_map(static fn (ListedFile $file): ?FileFlag => $rows[$file->fileId] ?? null, $files);
		$paths = array_map(static fn (ListedFile $file): string => $file->path, $files);
		return array_map(static fn (array $pair): array => [
			'raw' => self::wire($files[$pair['raw']]),
			'rendered' => self::wire($files[$pair['rendered']]),
			'sidecars' => array_map(static fn (int $key): array => self::wire($files[$key]), $pair['sidecars']),
			'keepRaw' => $pair['keepRaw'],
			'flag' => $pair['flag']->value,
		], RemovableRaws::pairs($paths, $fileRows, PairingExtensions::defaults()));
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
