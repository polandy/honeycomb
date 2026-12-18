<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The user's folder rules by path: which of two folders keeps its copies, and the folders no rule may beat (DUPLICATES-002, rule `folder`). */
final readonly class FolderRules {
	/** @var list<string> */
	private array $migrated;

	/**
	 * @param array<string, ?string> $pairs the kept folder by `key()` of two folders, null for *Decide per group*
	 * @param list<string> $migrated the folders that win over every partner, the first first
	 * @param array<string, true> $locked the selection and slideshow folders
	 */
	public function __construct(
		private array $pairs = [],
		array $migrated = [],
		private array $locked = [],
	) {
		$this->migrated = array_map(static fn (string $folder): string => trim($folder, '/'), $migrated);
	}

	/** The key of the pair of two folders, the same in either order. */
	public static function key(string $one, string $other): string {
		return strcmp($one, $other) <= 0 ? "$one\0$other" : "$other\0$one";
	}

	/** The rules with the pair rule of two folders in place of the stored one. */
	public function withPair(string $one, string $other, ?string $keep): self {
		return new self([self::key($one, $other) => $keep] + $this->pairs, $this->migrated, $this->locked);
	}

	/** Whether no rule is stored. */
	public function isEmpty(): bool {
		return $this->pairs === [] && $this->migrated === [];
	}

	/** The folder of the two whose copies the rules keep, null when no rule tells them apart. */
	public function kept(string $one, string $other): ?string {
		if ($one === $other) {
			return null;
		}
		$key = self::key($one, $other);
		if (array_key_exists($key, $this->pairs)) {
			return $this->pairs[$key];
		}
		foreach ($this->migrated as $folder) {
			[$inOne, $inOther] = [self::within($one, $folder), self::within($other, $folder)];
			if ($inOne || $inOther) {
				return $inOne && $inOther ? null : ($inOne ? $one : $other);
			}
		}
		return null;
	}

	/** Whether a copy in `$folder` loses to one in `$other`; a locked copy never does. */
	public function loses(string $folder, string $other): bool {
		return !$this->isLocked($folder) && $this->kept($folder, $other) === $other;
	}

	/** Whether the copies in `$folder` belong to *Selection folders* (DUPLICATES-006). */
	public function isLocked(string $folder): bool {
		return isset($this->locked[$folder]);
	}

	private static function within(string $path, string $folder): bool {
		return $path === $folder || str_starts_with($path, $folder . '/');
	}
}
