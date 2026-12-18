<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Folder;

use OCA\Honeycomb\Domain\OrphanedSidecarRule;
use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\Domain\PhotoFiles;
use OCA\Honeycomb\Domain\PictureCount;
use OCA\Honeycomb\Domain\PictureTally;
use OCA\Honeycomb\Domain\Store\PicturesBelow;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/** Lists the child folders of one folder for the folder picker (ADR 0011). */
final class FolderService {
	public function __construct(
		private UserFolderResolver $folders,
		private PicturesBelow $below,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * The child folders of `$path`, hidden ones included, unsorted, with their own and below counts paired by `$extensions` (null for a hidden or unlistable child).
	 * @return list<array{fileId: int, name: string, path: string, hasSubfolders: bool, pictures: ?int, picturesBelow: ?int, picturesBelowApproximate: bool, orphanedSidecars: ?int, orphanedSidecarsBelow: ?int}>
	 * @throws FolderNotFoundException for a foreign, vanished or non-folder path
	 * @throws FolderNotReadableException when the user may not read the folder
	 */
	public function children(IUser $user, string $path, PairingExtensions $extensions): array {
		$folder = $this->folders->folder($user, $path);
		$userFolder = $this->folders->userFolder($user);
		try {
			$nodes = $folder->getDirectoryListing();
		} catch (NotPermittedException) {
			throw new FolderNotReadableException($path);
		}
		$listed = [];
		foreach ($nodes as $node) {
			$relative = $userFolder->getRelativePath($node->getPath());
			if ($node instanceof Folder && $relative !== null) {
				$listed[] = [$node, $relative, $this->contents($node, $extensions)];
			}
		}
		$countable = array_values(array_map(static fn (array $entry): Folder => $entry[0], array_filter($listed, static fn (array $entry): bool => $entry[2]['countable'])));
		$below = $countable === [] ? [] : $this->picturesBelow($folder, $countable, $extensions);
		return array_map(static function (array $entry) use ($below): array {
			[$node, $relative, $own] = $entry;
			$count = $below[$node->getId()] ?? null;
			return [
				'fileId' => $node->getId(),
				'name' => $node->getName(),
				'path' => $relative,
				'hasSubfolders' => $own['hasSubfolders'],
				'pictures' => $own['pictures'],
				'picturesBelow' => $count?->pictures,
				'picturesBelowApproximate' => $count->approximate ?? false,
				'orphanedSidecars' => $own['orphanedSidecars'],
				'orphanedSidecarsBelow' => $count?->orphans,
			];
		}, $listed);
	}

	/**
	 * Whether `$folder` has a subfolder and its own counts from one listing; `countable` when the counts below are to be asked.
	 * @return array{hasSubfolders: bool, pictures: ?int, orphanedSidecars: ?int, countable: bool}
	 */
	private function contents(Folder $folder, PairingExtensions $extensions): array {
		try {
			$nodes = $folder->getDirectoryListing();
		} catch (NotPermittedException|NotFoundException) {
			return ['hasSubfolders' => false, 'pictures' => null, 'orphanedSidecars' => null, 'countable' => false];
		}
		$hasSubfolders = false;
		$photos = $videos = $sidecars = [];
		foreach ($nodes as $node) {
			$hasSubfolders = $hasSubfolders || $node instanceof Folder;
			if (!$node instanceof File || str_starts_with($node->getName(), '.')) {
				continue;
			}
			if (PhotoFiles::isSidecar($node)) {
				$sidecars[] = $node->getName();
			} elseif (PhotoFiles::isPhoto($node)) {
				$photos[] = $node->getName();
			} elseif (OrphanedSidecarRule::isVideo($node)) {
				$videos[] = $node->getName();
			}
		}
		if (str_starts_with($folder->getName(), '.')) {
			return ['hasSubfolders' => $hasSubfolders, 'pictures' => null, 'orphanedSidecars' => null, 'countable' => false];
		}
		$own = PictureTally::of($photos, $videos, $sidecars, $extensions);
		return ['hasSubfolders' => $hasSubfolders, 'pictures' => $own['pictures'], 'orphanedSidecars' => $own['orphans'], 'countable' => true];
	}

	/**
	 * The pictures and orphaned sidecars below each of `$children` by file id, none when the file cache cannot tell.
	 * @param non-empty-list<Folder> $children
	 * @return array<int, PictureCount>
	 */
	private function picturesBelow(Folder $parent, array $children, PairingExtensions $extensions): array {
		try {
			return $this->below->countEach($parent, $children, $extensions);
		} catch (\OCP\DB\Exception $e) {
			$this->logger->warning('Could not count the pictures below a folder.', ['exception' => $e]);
			return [];
		}
	}
}
