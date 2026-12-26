<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Sidecar;

use OCA\Honeycomb\Domain\PhotoFiles;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\NotFoundException;

/** The images sidecars belong to, for one save: each folder is listed at most once. */
final class SidecarImages {
	/** @var array<string, array<string, list<File>>> the listed images by folder path and lower-case base name */
	private array $byBaseName = [];

	/**
	 * The images of a sidecar's name: `IMG.NEF.xmp` names one with its extension, `IMG.xmp` every one that shares its base name (XMP-002.4).
	 * @return list<File>
	 */
	public function of(Folder $folder, string $sidecarName): array {
		$withoutExtension = substr($sidecarName, 0, -strlen('.xmp'));
		try {
			$image = $folder->get($withoutExtension);
		} catch (NotFoundException) {
			return $this->imagesByBaseName($folder)[strtolower($withoutExtension)] ?? [];
		}
		return $image instanceof File && self::isImage($image) ? [$image] : [];
	}

	/** @return array<string, list<File>> */
	private function imagesByBaseName(Folder $folder): array {
		$path = $folder->getPath();
		if (!isset($this->byBaseName[$path])) {
			$this->byBaseName[$path] = [];
			foreach ($folder->getDirectoryListing() as $node) {
				if ($node instanceof File && self::isImage($node)) {
					$this->byBaseName[$path][strtolower(pathinfo($node->getName(), PATHINFO_FILENAME))][] = $node;
				}
			}
		}
		return $this->byBaseName[$path];
	}

	private static function isImage(File $file): bool {
		return PhotoFiles::isListedType($file) && !PhotoFiles::isSidecar($file);
	}
}
