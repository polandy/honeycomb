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
	/** @var array<string, array<string, list<string>>> the names of the listed images by folder path and lower-case base name */
	private array $namesByBaseName = [];

	/**
	 * The images of a sidecar's name: `IMG.NEF.xmp` names one with its extension, `IMG.xmp` every one that shares its base name (XMP-002.4).
	 * @return list<File>
	 */
	public function of(Folder $folder, string $sidecarName): array {
		$withoutExtension = substr($sidecarName, 0, -strlen('.xmp'));
		$named = self::imageOf($folder, $withoutExtension);
		if ($named !== null) {
			return [$named];
		}
		// Read one by one: a folder listing adds UPDATE to a file shared alone.
		$images = array_map(static fn (string $name): ?File => self::imageOf($folder, $name), $this->namesByBaseName($folder)[strtolower($withoutExtension)] ?? []);
		return array_values(array_filter($images));
	}

	/**
	 * The images a new sidecar may be created for: none when an entry that is no image has the exact name, as `IMG` beside `IMG.NEF` (XMP-002.4).
	 * @return list<File>
	 */
	public function ofNew(Folder $folder, string $sidecarName): array {
		$withoutExtension = substr($sidecarName, 0, -strlen('.xmp'));
		return $folder->nodeExists($withoutExtension) && self::imageOf($folder, $withoutExtension) === null ? [] : $this->of($folder, $sidecarName);
	}

	private static function imageOf(Folder $folder, string $name): ?File {
		try {
			$node = $folder->get($name);
		} catch (NotFoundException) {
			return null;
		}
		return $node instanceof File && self::isImage($node) ? $node : null;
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
