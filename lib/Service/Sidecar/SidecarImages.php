<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Sidecar;

use OCA\Honeycomb\Domain\PhotoFiles;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\Node;
use OCP\Files\NotFoundException;

/** The images sidecars belong to, for one save: each folder is listed at most once. */
final class SidecarImages {
	/** @var array<string, array<string, list<string>>> the names of the listed images by folder path and lower-case base name */
	private array $namesByBaseName = [];

	/**
	 * The images of a sidecar's name: `IMG.NEF.xmp` names one with its extension, `IMG.xmp` every one that shares its base name (XMP-002.4).
	 * @return list<File>
	 */
	public function of(Folder $folder, string $sidecarName): array {
		$withoutExtension = substr($sidecarName, 0, -strlen('.xmp'));
		$names = $folder->nodeExists($withoutExtension) ? [$withoutExtension] : $this->namesByBaseName($folder)[strtolower($withoutExtension)] ?? [];
		$images = [];
		foreach ($names as $name) {
			// Read one by one: a folder listing adds UPDATE to a file shared alone.
			$image = self::nodeOf($folder, $name);
			if ($image instanceof File && self::isImage($image)) {
				$images[] = $image;
			}
		}
		return $images;
	}

	private static function nodeOf(Folder $folder, string $name): ?Node {
		try {
			return $folder->get($name);
		} catch (NotFoundException) {
			return null;
		}
	}

	/** @return array<string, list<string>> */
	private function namesByBaseName(Folder $folder): array {
		$path = $folder->getPath();
		if (!isset($this->namesByBaseName[$path])) {
			$this->namesByBaseName[$path] = [];
			foreach ($folder->getDirectoryListing() as $node) {
				if ($node instanceof File && self::isImage($node)) {
					$this->namesByBaseName[$path][strtolower(pathinfo($node->getName(), PATHINFO_FILENAME))][] = $node->getName();
				}
			}
		}
		return $this->namesByBaseName[$path];
	}

	private static function isImage(File $file): bool {
		return PhotoFiles::isListedType($file) && !PhotoFiles::isSidecar($file);
	}
}
