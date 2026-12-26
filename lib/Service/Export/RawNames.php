<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Export;

use OCA\Honeycomb\Domain\PairingRules;
use OCA\Honeycomb\Domain\RelativePath;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\Node;
use OCP\IUser;

/** Finds the RAWs an exported copy would pair with by the user's pairing settings, as `rawNamesAround` in `src/logic/pairing.ts` does (EDIT-008.18). */
final class RawNames {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private SettingsService $settings,
		private UserFolderResolver $folders,
	) {
	}

	/**
	 * The base names, folded by `ExportName`, of the RAWs a copy in the folder could pair with.
	 * @param array<Node> $nodes what the folder holds
	 * @return list<string>
	 */
	public function around(IUser $user, RelativePath $path, array $nodes): array {
		$rules = $this->settings->pairingRules($user->getUID());
		if ($rules->extensions->roleOf(ExportName::EXTENSION) !== 'rendered') {
			return [];
		}
		$names = [];
		foreach ($rules->subfolders === null ? $nodes : $this->pairingNodes($user, $path, $nodes, $rules) as $node) {
			$name = $node->getName();
			$dot = strrpos($name, '.');
			if ($node instanceof File && $dot !== false && $rules->extensions->roleOf(substr($name, $dot + 1)) === 'raw') {
				$names[] = ExportName::folded(substr($name, 0, $dot));
			}
		}
		return $names;
	}

	/**
	 * What lies in the folder the copy pairs in and in its RAW and rendered subfolders.
	 * @param array<Node> $nodes
	 * @return list<Node>
	 */
	private function pairingNodes(IUser $user, RelativePath $path, array $nodes, PairingRules $rules): array {
		$slash = (int)strrpos($path->absolute(), '/');
		try {
			$home = $rules->isSubfolder(substr($path->absolute(), $slash + 1))
				? $this->folders->folder($user, substr($path->absolute(), 0, $slash) ?: '/')->getDirectoryListing()
				: $nodes;
		} catch (FolderNotReadableException) {
			// Files the user cannot list never pair, so the copy's own folder is all there is.
			return array_values($nodes);
		}
		$all = array_values($home);
		foreach ($home as $node) {
			if ($node instanceof Folder && $rules->isSubfolder($node->getName()) && $node->isReadable()) {
				array_push($all, ...array_values($node->getDirectoryListing()));
			}
		}
		return $all;
	}
}
