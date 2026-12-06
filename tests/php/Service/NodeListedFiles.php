<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Domain\ListedFile;
use OCA\Honeycomb\Domain\PhotoFiles;
use OCA\Honeycomb\Domain\Store\ListedFiles;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\Node;

/** Reads the listed files from the stubbed nodes of `FakeFiles`, folder by folder as the node API walks them; `$failure` is thrown instead when set. */
final class NodeListedFiles implements ListedFiles {
	public const int PAGE = 1_000;

	public ?\Exception $failure = null;

	#[\Override]
	public function pages(Folder $userFolder, Folder $folder, bool $subfolders, array $excluded): \Generator {
		if ($this->failure !== null) {
			throw $this->failure;
		}
		$owner = $userFolder->getOwner()?->getUID();
		$page = [];
		foreach ($subfolders ? $this->walkBelow($userFolder, $folder, array_flip($excluded)) : $folder->getDirectoryListing() as $node) {
			if ($node instanceof File && self::isListed($folder, $node)) {
				$page[] = new ListedFile($node->getId(), (string)$userFolder->getRelativePath($node->getPath()), (int)$node->getSize(), $node->getMTime(), $node->getEtag(), $node->getMimetype(), $node->getParent()->getPermissions(), $owner !== null && $node->getOwner()?->getUID() === $owner);
				if (count($page) === self::PAGE) {
					yield $page;
					$page = [];
				}
			}
		}
		if ($page !== []) {
			yield $page;
		}
	}

	private static function isListed(Folder $folder, File $node): bool {
		$relative = $folder->getRelativePath($node->getPath());
		return $relative !== null && preg_match('#/\.#', $relative) !== 1 && PhotoFiles::isListedType($node);
	}

	/**
	 * @param array<string, int> $excluded
	 * @return \Generator<Node>
	 */
	private function walkBelow(Folder $userFolder, Folder $folder, array $excluded): \Generator {
		$pending = [$folder];
		while (($current = array_pop($pending)) !== null) {
			$subfolders = [];
			foreach ($current->getDirectoryListing() as $node) {
				if (!$node instanceof Folder) {
					yield $node;
				} elseif (!str_starts_with($node->getName(), '.') && $node->isReadable() && !isset($excluded[(string)$userFolder->getRelativePath($node->getPath())])) {
					$subfolders[] = $node;
				}
			}
			array_push($pending, ...array_reverse($subfolders));
		}
	}
}
