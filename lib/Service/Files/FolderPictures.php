<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Files;

use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\Domain\PhotoFiles;
use OCA\Honeycomb\Domain\PictureGroups;
use OCP\Files\File;

/** Finds the files that make one picture with a file, paired as the listings pair them (LISTING-002); each folder is listed once. */
final class FolderPictures {
	/** @var array<string, array<int, list<File>>> the pictures by folder path and the id of each of their files */
	private array $byFolder = [];

	public function __construct(
		private readonly PairingExtensions $extensions,
	) {
	}

	/**
	 * The photos and sidecars of the picture of `$file`, only the file itself when it pairs with none.
	 * @return list<File>
	 * @throws \OCP\Files\NotFoundException
	 */
	public function of(File $file): array {
		$folder = $file->getParent();
		$pictures = $this->byFolder[$folder->getPath()] ??= $this->grouped($folder->getDirectoryListing());
		return $pictures[$file->getId()] ?? [$file];
	}

	/**
	 * Pairs what the duplicates listing reads: any other file could make a picture ambiguous here only.
	 * @param array<array-key, \OCP\Files\Node> $nodes
	 * @return array<int, list<File>>
	 */
	private function grouped(array $nodes): array {
		$files = [];
		foreach ($nodes as $node) {
			if ($node instanceof File && (PhotoFiles::isPhoto($node) || PhotoFiles::isSidecar($node))) {
				$files[$node->getId()] = $node;
			}
		}
		$names = array_map(static fn (File $file): string => '/' . $file->getName(), $files);
		$pictures = [];
		foreach (PictureGroups::of($names, $this->extensions, null) as ['members' => $members, 'sidecars' => $sidecars]) {
			$picture = array_map(static fn (int $fileId): File => $files[$fileId], [...$members, ...$sidecars]);
			foreach ([...$members, ...$sidecars] as $fileId) {
				$pictures[$fileId] = $picture;
			}
		}
		return $pictures;
	}
}
