<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Duplicates;

use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\DifferenceHash;
use OCA\Honeycomb\Domain\DuplicateCopy;
use OCA\Honeycomb\Domain\DuplicateGroups;
use OCA\Honeycomb\Domain\DuplicateLinks;
use OCA\Honeycomb\Domain\FolderKind;
use OCA\Honeycomb\Domain\PhotoCopies;
use OCA\Honeycomb\Domain\Store\DuplicateDismissalStore;
use OCA\Honeycomb\Domain\Store\LibraryHashes;
use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\Service\Hash\HashFailedException;
use OCA\Honeycomb\Service\Hash\HashSource;
use OCP\Files\File;
use OCP\IUser;

/** Finds the duplicate group of one photo by its size and hashes, reading the names only of the folders that hold a candidate (DUPLICATES-009, ADR 0123). */
final class PhotoCopyFinder {
	/** The most content hashes one look-up computes on the spot. */
	public const int SPOT_HASHES = 8;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private DuplicateFinder $library,
		private LibraryHashes $hashes,
		private DuplicateDismissalStore $dismissals,
		private PairRules $rules,
	) {
	}

	/**
	 * The group of DUPLICATES-002 that holds the picture of `$photo`, over every library root, without a dismissed one.
	 * Same-size leads without a content hash are hashed through `$spot`, at most `SPOT_HASHES`, and the result is kept for this answer only.
	 * @param array<int, FolderKind> $overrides the user's folder kinds by folder id
	 * @param \Closure(): void $proceed called between the steps; what it throws ends the search
	 * @throws \OCP\DB\Exception
	 * @throws \OCP\Files\NotFoundException when the photo's folder vanished
	 */
	public function groupOf(IUser $user, File $photo, HashSource $spot, array $overrides, \Closure $proceed): PhotoCopies {
		$folders = $this->library->folders($user, '/');
		$pictures = new LibraryPictures($folders, fn (array $some): array => $this->library->pictures($user, $some));
		$pictures->need([$photo->getParent()->getId()]);
		$lead = $pictures->leadOf($photo->getId());
		if ($lead === null) {
			return new PhotoCopies(null);
		}
		[$spotted, $notChecked] = $this->onTheSpot($user, $lead, $pictures, $spot, $proceed);
		$linked = $this->linked($lead, array_keys($folders), $pictures, $spotted, $proceed);
		if (count($linked) < 2) {
			return new PhotoCopies(null, $notChecked);
		}
		$dismissed = array_flip($this->dismissals->fingerprints($user->getUID()));
		$byPath = array_flip($folders);
		$rules = $this->rules->rules($user, $byPath, $overrides, null);
		foreach (DuplicateGroups::of($this->library->withFacts($user->getUID(), $linked), $rules) as $group) {
			$leads = array_map(static fn (DuplicateCopy $copy): int => $copy->lead, $group->copies);
			if (in_array($lead, $leads, true) && !isset($dismissed[$group->id])) {
				$paths = array_map(static fn (DuplicateCopy $copy): string => $copy->folder, $group->copies);
				return new PhotoCopies($group, $notChecked, array_intersect_key($byPath, array_flip($paths)));
			}
		}
		return new PhotoCopies(null, $notChecked);
	}

	/**
	 * The content hashes computed now of `$lead` and of the leads of its size that have none, at most `SPOT_HASHES`, and how many stayed unhashed.
	 * @param \Closure(): void $proceed
	 * @return array{array<int, ContentHash>, int}
	 * @throws \OCP\DB\Exception
	 */
	private function onTheSpot(IUser $user, int $lead, LibraryPictures $pictures, HashSource $spot, \Closure $proceed): array {
		$size = $pictures->files()[$lead]['size'];
		$sameSize = $this->hashes->ofSize($size);
		$pictures->need($sameSize);
		$files = $pictures->files();
		$drafts = $pictures->drafts($sameSize + [$lead => true]);
		$leads = array_filter(array_map(static fn (array $draft): int => $draft[0]['fileId'], $drafts), static fn (int $other): bool => $other !== $lead && $files[$other]['size'] === $size);
		if ($leads === []) {
			return [[], 0];
		}
		sort($leads);
		[$stored] = $this->library->current($drafts, $files);
		$missing = array_values(array_filter([$lead, ...$leads], static fn (int $fileId): bool => !isset($stored[$fileId])));
		$notChecked = max(0, count($missing) - self::SPOT_HASHES);
		$spotted = [];
		foreach (array_slice($missing, 0, self::SPOT_HASHES) as $fileId) {
			$proceed();
			try {
				$hash = $spot->content($user, $fileId);
			} catch (HashFailedException) {
				$notChecked++;
				continue;
			}
			if ($hash->etag === $files[$fileId]['etag']) {
				$spotted[$fileId] = $hash;
			} else {
				$notChecked++;
			}
		}
		return [$spotted, $notChecked];
	}

	/**
	 * The copies linked to `$lead`, directly or through another copy, by content hash or within the same-image distance, `$lead` included.
	 * @param list<int> $folderIds the library's folders
	 * @param array<int, ContentHash> $spotted
	 * @param \Closure(): void $proceed
	 * @return list<DuplicateCopy>
	 * @throws \OCP\DB\Exception
	 */
	private function linked(int $lead, array $folderIds, LibraryPictures $pictures, array $spotted, \Closure $proceed): array {
		$reached = [$lead => true];
		$latest = $reached;
		$copies = [];
		$visuals = null;
		while ($latest !== []) {
			$proceed();
			$drafts = $pictures->drafts($latest);
			[$contents, $visual] = $this->library->current($drafts, $pictures->files());
			$found = DuplicateFinder::copiesOf($drafts, $pictures->files(), $spotted + $contents, $visual);
			$copies = [...$copies, ...$found];
			$candidates = $this->sameContent($found, $spotted, $pictures);
			$hashes = array_values(array_filter(array_map(static fn (DuplicateCopy $copy): ?string => $copy->visualHash, $found), is_string(...)));
			if ($hashes !== []) {
				$visuals ??= $this->visuals($folderIds);
				$proceed();
				$candidates += self::close($hashes, $visuals);
			}
			$candidates = array_diff_key($candidates, $reached);
			$pictures->need($candidates);
			$latest = array_fill_keys(array_map(static fn (array $draft): int => $draft[0]['fileId'], $pictures->drafts($candidates)), true);
			$reached += $latest;
		}
		return $copies;
	}

	/**
	 * The folder ids of the files with the content hash of one of `$copies`, stored or computed now, by file id.
	 * @param list<DuplicateCopy> $copies
	 * @param array<int, ContentHash> $spotted
	 * @return array<int, int>
	 * @throws \OCP\DB\Exception
	 */
	private function sameContent(array $copies, array $spotted, LibraryPictures $pictures): array {
		$shas = array_values(array_unique(array_filter(array_map(static fn (DuplicateCopy $copy): ?string => $copy->sha256, $copies), is_string(...))));
		if ($shas === []) {
			return [];
		}
		$files = $pictures->files();
		$same = array_filter($spotted, static fn (ContentHash $hash): bool => in_array($hash->sha256, $shas, true));
		return $this->hashes->ofContent($shas) + array_map(static fn (ContentHash $hash): int => $files[$hash->fileId]['parent'], $same);
	}

	/**
	 * The visual hashes of the library as integers, by folder and file id: a few bytes a photo, where a row or an object takes hundreds.
	 * @param list<int> $folderIds
	 * @return array<int, array<int, int>>
	 * @throws \OCP\DB\Exception
	 */
	private function visuals(array $folderIds): array {
		$visuals = [];
		foreach ($this->hashes->visual($folderIds, DifferenceHash::METHOD) as $row) {
			$visuals[$row['parent']][$row['fileId']] = VisualHash::toInteger($row['hash']);
		}
		return $visuals;
	}

	/**
	 * The folder ids of the files within the same-image distance of one of `$hashes`, by file id.
	 * @param list<string> $hashes
	 * @param array<int, array<int, int>> $visuals
	 * @return array<int, int>
	 */
	private static function close(array $hashes, array $visuals): array {
		$close = [];
		foreach (array_unique(array_map(VisualHash::toInteger(...), $hashes)) as $from) {
			foreach ($visuals as $folderId => $files) {
				foreach ($files as $fileId => $hash) {
					if (VisualHash::integersApart($from, $hash) <= DuplicateLinks::SAME_IMAGE_BITS) {
						$close[$fileId] = $folderId;
					}
				}
			}
		}
		return $close;
	}
}
