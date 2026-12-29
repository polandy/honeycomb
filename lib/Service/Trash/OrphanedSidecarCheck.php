<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Honeycomb\Domain\OrphanedSidecarRule;
use OCA\Honeycomb\Domain\PhotoFiles;
use OCA\Honeycomb\Domain\Store\FolderChildren;
use OCA\Honeycomb\Domain\Store\FolderChildrenUnreadableException;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\Mount\IMountManager;
use OCP\Files\Mount\IMountPoint;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use Psr\Log\LoggerInterface;

/** Checks right before its move that no media file of its folder owns a sidecar, read afresh each time (XMP-009.24, ADR 0099). */
final class OrphanedSidecarCheck {
	public function __construct(
		private FolderChildren $children,
		private IMountManager $mounts,
		private LoggerInterface $logger,
	) {
	}

	/** `Trashed` when the sidecar is orphaned, else why it stays. */
	public function check(File $sidecar): TrashResult {
		try {
			$folder = $sidecar->getParent();
			if (!$folder->isReadable()) {
				return TrashResult::NotPermitted;
			}
			if ($this->holdsMount($folder)) {
				return OrphanedSidecarRule::isOrphan($sidecar, $folder->getDirectoryListing()) ? TrashResult::Trashed : TrashResult::NotOrphaned;
			}
			return $this->checkNames($sidecar->getId(), $this->children->of($folder));
		} catch (NotFoundException) {
			return TrashResult::NotFound;
		} catch (NotPermittedException) {
			return TrashResult::NotPermitted;
		} catch (FolderChildrenUnreadableException $e) {
			$this->logger->warning('A folder could not be read, so its orphaned sidecar stays', ['fileId' => $sidecar->getId(), 'exception' => $e]);
			return TrashResult::Failed;
		}
	}

	/** Whether another storage is mounted in the folder itself: a file shared into it has no row under the folder. */
	private function holdsMount(Folder $folder): bool {
		$path = rtrim($folder->getPath(), '/');
		return array_filter($this->mounts->findIn($path), static fn (IMountPoint $mount): bool => dirname(rtrim($mount->getMountPoint(), '/')) === $path) !== [];
	}

	/** @param list<array{fileId: int, name: string, mimetype: string}> $children */
	private function checkNames(int $sidecarId, array $children): TrashResult {
		$sidecar = null;
		$media = [];
		foreach ($children as $child) {
			if ($child['fileId'] === $sidecarId) {
				$sidecar = $child['name'];
			} elseif (PhotoFiles::isMediaNamed($child['name'], $child['mimetype'])) {
				$media[] = $child['name'];
			}
		}
		if ($sidecar === null) {
			$this->logger->warning('A folder was read without its orphaned sidecar, so it stays', ['fileId' => $sidecarId]);
			return TrashResult::NotFound;
		}
		return OrphanedSidecarRule::orphanNames($media, [$sidecar]) === [] ? TrashResult::NotOrphaned : TrashResult::Trashed;
	}
}
