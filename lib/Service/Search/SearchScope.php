<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Search;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\LibraryRootPaths;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCP\IUser;

/** The folders a search run starts from: every library root, one root, or one folder below a root (SEARCH-004). */
final class SearchScope {
	private const string HOME = '/';

	public function __construct(
		private SettingsService $settings,
	) {
	}

	/**
	 * The start folders as user paths, each with the root it lies in, in the order of the roots list.
	 * @return list<array{root: string, start: string}>
	 * @throws InvalidRequestException with `bad-value` for a `path` without a `root`
	 * @throws FolderNotFoundException for a `root` that is no library root or a `path` outside it
	 */
	public function of(IUser $user, string $root, string $path): array {
		$roots = $this->roots($user);
		if ($root === '') {
			if ($path !== '') {
				throw InvalidRequestException::because(Reason::BadValue, 'path needs a root');
			}
			return array_map(static fn (string $each): array => ['root' => $each, 'start' => $each], $roots);
		}
		$chosen = LibraryRootPaths::normalize($root);
		if (!in_array($chosen, $roots, true)) {
			throw new FolderNotFoundException($root);
		}
		if ($path === '') {
			return [['root' => $chosen, 'start' => $chosen]];
		}
		if ($chosen !== self::HOME && !LibraryRootPaths::isInside($path, $chosen)) {
			throw new FolderNotFoundException($path);
		}
		return [['root' => $chosen, 'start' => LibraryRootPaths::normalize($path)]];
	}

	/** @return non-empty-list<string> the user's library roots, the home folder when none is set */
	private function roots(IUser $user): array {
		/** @var mixed $stored */
		$stored = $this->settings->get($user)->libraryRoots ?? [];
		$roots = [];
		if (is_array($stored)) {
			/** @var mixed $each */
			foreach ($stored as $each) {
				if (is_string($each)) {
					$roots[] = LibraryRootPaths::normalize($each);
				}
			}
		}
		$roots = array_values(array_unique($roots));
		return $roots === [] ? [self::HOME] : $roots;
	}
}
