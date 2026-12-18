<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Duplicates;

use OCA\Honeycomb\Domain\FolderKind;
use OCA\Honeycomb\Domain\FolderKindDetector;
use OCA\Honeycomb\Domain\FolderRules;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\PairRule;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\RelativePath;
use OCA\Honeycomb\Domain\Store\FolderKindStore;
use OCA\Honeycomb\Domain\Store\PairRuleStore;
use OCA\Honeycomb\Service\Files\FolderNotFoundException;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Settings\LibraryRootsGuard;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCP\Files\Folder;
use OCP\Files\NotFoundException;
use OCP\IUser;

/**
 * A user's folder rules: read with the migration of the old folder priority, written per pair (DUPLICATES-007, ADR 0121).
 * @psalm-type Target = array{a: string, b: string, keep: ?string, rule: PairRule}
 */
final class PairRules {
	private const array LOCKED = [FolderKind::Selection, FolderKind::Slideshow];

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private PairRuleStore $store,
		private SettingsService $settings,
		private UserFolderResolver $folders,
		private LibraryRootsGuard $roots,
		private FolderKindStore $kinds,
	) {
	}

	/**
	 * The rules by path for the scanned folders, with `$draft` in place of its pair's stored rule.
	 * @param array<array-key, int> $folders the scanned folder ids by path
	 * @param array<int, FolderKind> $overrides the user's folder kinds by folder id
	 * @throws \OCP\DB\Exception
	 */
	public function rules(IUser $user, array $folders, array $overrides, ?PairRule $draft = null): FolderRules {
		$paths = array_map(strval(...), array_flip($folders));
		$pairs = [];
		$migrated = [];
		$home = $this->folders->userFolder($user);
		foreach ($this->stored($user) as $rule) {
			if ($rule->isMigrated()) {
				$path = $paths[$rule->folderId] ?? self::pathOf($home, $rule->folderId);
				if ($path !== null) {
					$migrated[] = $path;
				}
			} elseif (isset($paths[$rule->folderId], $paths[$rule->partnerId])) {
				$pairs[FolderRules::key($paths[$rule->folderId], $paths[$rule->partnerId])] = $rule->keepId === null ? null : ($paths[$rule->keepId] ?? null);
			}
		}
		$locked = [];
		foreach ($folders as $path => $folderId) {
			if (in_array($overrides[$folderId] ?? FolderKindDetector::detect((string)$path), self::LOCKED, true)) {
				$locked[(string)$path] = true;
			}
		}
		$rules = new FolderRules($pairs, $migrated, $locked);
		if ($draft !== null && isset($paths[$draft->folderId], $paths[$draft->partnerId])) {
			$rules = $rules->withPair($paths[$draft->folderId], $paths[$draft->partnerId], $draft->keepId === null ? null : ($paths[$draft->keepId] ?? null));
		}
		return $rules;
	}

	/**
	 * Stores the rule of the pair of folders `$a` and `$b`, keeping `$keep` or none.
	 * @return array{a: string, b: string, keep: ?string}
	 * @throws InvalidRequestException with `bad-path`, `bad-value` or `locked`
	 * @throws FolderNotFoundException when a path is no folder
	 * @throws FolderNotReadableException when the user may not read one
	 * @throws \OCP\DB\Exception
	 */
	public function put(IUser $user, mixed $a, mixed $b, mixed $keep): array {
		$target = $this->target($user, $a, $b, $keep, false);
		$this->store->set($user->getUID(), $target['rule']);
		return ['a' => $target['a'], 'b' => $target['b'], 'keep' => $target['keep']];
	}

	/**
	 * The checked pair of a request: both paths, the kept one and the rule by folder ids.
	 * @return Target
	 * @throws InvalidRequestException with `bad-path`, `bad-value` or `locked`
	 * @throws FolderNotFoundException when a path is no folder
	 * @throws FolderNotReadableException when the user may not read one
	 * @throws \OCP\DB\Exception
	 */
	public function target(IUser $user, mixed $a, mixed $b, mixed $keep, bool $needsKeep): array {
		[$one, $other] = [RelativePath::fromRequest($a), RelativePath::fromRequest($b)];
		$this->roots->ensureInside($user, $one->absolute());
		$this->roots->ensureInside($user, $other->absolute());
		$kept = is_string($keep) ? ltrim($keep, '/') : null;
		if ($one->value === $other->value || ($keep !== null && !in_array($kept, [$one->value, $other->value], true)) || ($needsKeep && $kept === null)) {
			throw InvalidRequestException::because(Reason::BadValue, 'a rule needs two folders and keeps one of them or none');
		}
		[$first, $second] = [$this->folders->folder($user, $one->absolute()), $this->folders->folder($user, $other->absolute())];
		$overrides = $this->kinds->overrides($user->getUID());
		foreach ([[$first, $one], [$second, $other]] as [$folder, $path]) {
			if (in_array($overrides[$folder->getId()] ?? FolderKindDetector::detect($path->value), self::LOCKED, true)) {
				throw InvalidRequestException::because(Reason::Locked, 'the copies of a selection or slideshow folder belong to Selection folders');
			}
		}
		$keepId = $kept === null ? null : ($kept === $one->value ? $first->getId() : $second->getId());
		return ['a' => $one->value, 'b' => $other->value, 'keep' => $kept, 'rule' => PairRule::pair($first->getId(), $second->getId(), $keepId)];
	}

	/**
	 * The stored rules, after turning the old folder priority into migrated rules once.
	 * @return list<PairRule>
	 * @throws \OCP\DB\Exception
	 */
	private function stored(IUser $user): array {
		$legacy = $this->settings->legacyDuplicateFolders($user->getUID());
		if ($legacy !== null) {
			$home = $this->folders->userFolder($user);
			foreach ($legacy as $position => $path) {
				$folder = self::folderAt($home, $path);
				if ($folder !== null) {
					$this->store->set($user->getUID(), new PairRule($folder->getId(), PairRule::EVERY_PARTNER, $folder->getId(), $position));
				}
			}
			$this->settings->forgetDuplicateFolders($user->getUID());
		}
		return $this->store->rules($user->getUID());
	}

	/** The folder at `$path` below the user's files, null for the home folder, a file or nothing. */
	private static function folderAt(Folder $home, string $path): ?Folder {
		if (trim($path, '/') === '') {
			return null;
		}
		try {
			$node = $home->get(trim($path, '/'));
		} catch (NotFoundException) {
			return null;
		}
		return $node instanceof Folder ? $node : null;
	}

	/** The path of a folder by its id below the user's files, null when it is gone. */
	private static function pathOf(Folder $home, int $folderId): ?string {
		$node = $home->getFirstNodeById($folderId);
		$path = $node instanceof Folder ? $home->getRelativePath($node->getPath()) : null;
		return $path === null || $path === '/' ? null : ltrim($path, '/');
	}
}
