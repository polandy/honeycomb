<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders\Xmp;

use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\Domain\PictureGroups;

/** The files of a photo's picture and the sidecars a write goes to, as `src/logic/xmp/targets.ts` finds them. */
final readonly class PictureFiles {
	private const string SIDECAR = 'xmp';

	/**
	 * @param ?string $raw the path of the RAW member
	 * @param ?string $rendered the path of the rendered member
	 * @param non-empty-list<int> $members their file ids, RAW first
	 * @param array<int, string> $sidecars the path of each existing one by file id, without darktable's duplicates
	 * @param list<string> $created the paths of those a write creates
	 */
	private function __construct(
		public ?string $raw,
		public ?string $rendered,
		public array $members,
		public array $sidecars,
		public array $created,
	) {
	}

	/**
	 * The picture of a photo in its folder; one the pairing does not know is a picture of its own with the sidecar named after it.
	 * @param array<int, string> $paths every file of the folder by file id, the photo's too
	 */
	public static function of(array $paths, int $fileId, PairingExtensions $extensions): self {
		$groups = PictureGroups::of($paths, $extensions, null);
		$bases = array_count_values(array_map(static fn (array $group): string => $extensions->pairingBase(basename($paths[$group['members'][0]])), $groups));
		/** @param array{members: list<int>, sidecars: list<int>} $group */
		$isAmbiguous = static fn (array $group): bool => $bases[$extensions->pairingBase(basename($paths[$group['members'][0]]))] > 1;
		foreach ($groups as $group) {
			if (in_array($fileId, $group['members'], true)) {
				$first = $paths[$group['members'][0]];
				$isVideo = $extensions->pairingBase(basename($first)) === self::fold(basename($first));
				$isShared = !$isVideo && !$isAmbiguous($group) && self::sharesSidecars(array_values(array_filter($groups, static fn (array $one): bool => !$isAmbiguous($one))), $paths);
				$isRaw = $extensions->roleOf(pathinfo($first, PATHINFO_EXTENSION)) === 'raw';
				$second = $group['members'][1] ?? null;
				$partner = $second === null ? null : $paths[$second];
				return self::withTargets($paths, $isRaw ? $first : null, $isRaw ? $partner : $first, $second === null ? [$group['members'][0]] : [$group['members'][0], $second], $group['sidecars'], $isShared);
			}
		}
		$name = basename($paths[$fileId]);
		$own = array_keys(array_filter($paths, static fn (string $path): bool => self::fold(pathinfo($path, PATHINFO_EXTENSION)) === self::SIDECAR && self::isOf($path, $name)));
		return self::withTargets($paths, null, $paths[$fileId], [$fileId], $own, false);
	}

	/** Whether the picture is a pair. */
	public function isPair(): bool {
		return $this->raw !== null && $this->rendered !== null;
	}

	/** Whether the sidecar is the RAW member's, which wins a tie. */
	public function isOfRaw(string $sidecar): bool {
		return $this->raw !== null && self::isOf($sidecar, basename($this->raw));
	}

	/** The file id of the rendered member whose embedded XMP counts: while it has neither a sidecar of its own nor a shared one (TAGS-002). */
	public function embeddedSource(): ?int {
		return $this->embeddedPath() === null ? null : $this->members[count($this->members) - 1];
	}

	/** The path of the sidecar still to create that replaces the embedded XMP, the rendered member's own or the shared one; null while that does not count. */
	public function embeddedPath(): ?string {
		$replacing = $this->rendered === null ? [] : array_diff($this->created, ["$this->raw." . self::SIDECAR]);
		return array_values($replacing)[0] ?? null;
	}

	/**
	 * @param array<int, string> $paths
	 * @param non-empty-list<int> $members
	 * @param list<int> $sidecars
	 */
	private static function withTargets(array $paths, ?string $raw, ?string $rendered, array $members, array $sidecars, bool $isShared): self {
		$names = array_map(static fn (int $member): string => basename($paths[$member]), $members);
		$base = self::fold(pathinfo($names[0], PATHINFO_FILENAME));
		$existing = [];
		$hasShared = false;
		foreach ($sidecars as $sidecar) {
			$isBase = self::stem($paths[$sidecar]) === $base;
			$isOwn = array_filter($names, static fn (string $name): bool => self::isOf($paths[$sidecar], $name)) !== [];
			if ($isBase || $isOwn) {
				$existing[$sidecar] = $paths[$sidecar];
				$hasShared = $hasShared || $isBase;
			}
		}
		$first = $paths[$members[0]];
		$missing = array_filter($members, static fn (int $member): bool => array_filter($existing, static fn (string $path): bool => self::isOf($path, basename($paths[$member]))) === []);
		$created = match (true) {
			$hasShared => [],
			$isShared => [rtrim(dirname($first), '/') . '/' . pathinfo($first, PATHINFO_FILENAME) . '.' . self::SIDECAR],
			default => array_values(array_map(static fn (int $member): string => $paths[$member] . '.' . self::SIDECAR, $missing)),
		};
		return new self($raw, $rendered, $members, $existing, $created);
	}

	/**
	 * Whether the folder names its sidecars after the base name (`IMG.xmp`) and none after a member file.
	 * @param list<array{members: list<int>, sidecars: list<int>}> $groups without the ambiguous ones
	 * @param array<int, string> $paths
	 */
	private static function sharesSidecars(array $groups, array $paths): bool {
		$shared = false;
		foreach ($groups as ['members' => $members, 'sidecars' => $sidecars]) {
			$names = array_map(static fn (int $member): string => self::fold(basename($paths[$member])), $members);
			$base = self::fold(pathinfo($paths[$members[0]], PATHINFO_FILENAME));
			foreach ($sidecars as $sidecar) {
				$stem = self::stem($paths[$sidecar]);
				if (in_array($stem, $names, true)) {
					return false;
				}
				$shared = $shared || $stem === $base;
			}
		}
		return $shared;
	}

	/** Whether the sidecar is `<member>.xmp`, ignoring case. */
	private static function isOf(string $sidecar, string $member): bool {
		return self::stem($sidecar) === self::fold($member);
	}

	private static function stem(string $path): string {
		return self::fold(pathinfo($path, PATHINFO_FILENAME));
	}

	private static function fold(string $name): string {
		return mb_strtolower($name, 'UTF-8');
	}
}
