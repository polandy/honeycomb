<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Files;

use OCA\Honeycomb\Domain\PhotoFiles;
use OCP\Files\File;

/** Finds the sidecars of photos in their folders, `IMG.jpg.xmp` and `IMG.xmp` in any case, listing each folder once. */
final class FolderSidecars {
	private const string ENDING = '.xmp';

	/** @var array<string, array<array-key, list<File>>> the sidecars by folder path and their name in small letters without the ending */
	private array $byFolder = [];

	/**
	 * The sidecars of one photo, as the pairing assigns them.
	 * @return list<File>
	 * @throws \OCP\Files\NotFoundException
	 */
	public function of(File $photo): array {
		$folder = $photo->getParent();
		$sidecars = $this->byFolder[$folder->getPath()] ??= self::listed($folder->getDirectoryListing());
		$name = mb_strtolower($photo->getName());
		return [...$sidecars[$name] ?? [], ...$sidecars[pathinfo($name, PATHINFO_FILENAME)] ?? []];
	}

	/**
	 * @param array<array-key, \OCP\Files\Node> $nodes
	 * @return array<array-key, list<File>>
	 */
	private static function listed(array $nodes): array {
		$sidecars = [];
		foreach ($nodes as $node) {
			if ($node instanceof File && PhotoFiles::isSidecar($node)) {
				$sidecars[substr(mb_strtolower($node->getName()), 0, -strlen(self::ENDING))][] = $node;
			}
		}
		return $sidecars;
	}
}
