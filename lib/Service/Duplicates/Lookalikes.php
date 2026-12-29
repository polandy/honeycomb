<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Duplicates;

use OCA\Honeycomb\Domain\CopyDrafts;
use OCA\Honeycomb\Domain\DifferenceHash;
use OCA\Honeycomb\Domain\DuplicateCopy;
use OCA\Honeycomb\Domain\FolderKind;
use OCA\Honeycomb\Domain\FolderKindDetector;
use OCA\Honeycomb\Domain\FolderLocks;
use OCA\Honeycomb\Domain\LibraryRootPaths;
use OCA\Honeycomb\Domain\LookalikeScope;
use OCA\Honeycomb\Domain\PhotoCopies;
use OCA\Honeycomb\Domain\PictureGroups;
use OCA\Honeycomb\Domain\SimilarPhotos;
use OCA\Honeycomb\Domain\Store\FolderDoneStore;
use OCA\Honeycomb\Domain\Store\FolderKindStore;
use OCA\Honeycomb\Domain\Store\KeptCopies;
use OCA\Honeycomb\Domain\Store\LibraryFiles;
use OCA\Honeycomb\Domain\Store\VisualHashStore;
use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\Service\Hash\HashSource;
use OCA\Honeycomb\Service\Listing\PhotoFacts;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCP\Files\File;
use OCP\IUser;

/**
 * The copies and similar photos of one photo, looked up on demand from the stored hashes, writing nothing (DUPLICATES-009, ADR 0123).
 * @psalm-type Lead = array{fileId: int, parent: int, name: string, size: int, etag: string, folder: string, members: list<int>, sidecarIds: list<int>}
 * @psalm-type Similar = array{fileId: int, name: string, folder: string, bits: int, offset: ?int, series: bool, kind: string, locked: bool, done: bool, part: string, etag: string, members: list<int>, sidecarIds: list<int>}
 * @psalm-type Answer = array{fileId: int, lead: int, copies: ?array<string, mixed>, notChecked: int, similar: list<Similar>, notCompared: int, unhashedFolders: list<string>, unreadable: int, scope: array<string, array{folders: int, photos: int}>}
 */
final class Lookalikes {
	/** The scope folders whose names are read at a time, so the memory follows a few folders, not the scope. */
	private const int FOLDERS_AT_ONCE = 20;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private PhotoCopyFinder $finder,
		private HashSource $spot,
		private LookalikeFolders $folders,
		private LibraryFiles $files,
		private VisualHashStore $visualHashes,
		private PhotoFacts $facts,
		private SettingsService $settings,
		private FolderKindStore $kinds,
		private FolderLocks $locks,
		private FolderDoneStore $done,
		private KeptCopies $kept,
	) {
	}

	/**
	 * The copies of `$photo` from every library root and its similar photos in `$scope`.
	 * @param \Closure(): void $proceed called between the steps; what it throws ends the look-up
	 * @return Answer
	 * @throws \OCP\Files\NotFoundException when a folder vanished while it was read
	 * @throws \OCP\DB\Exception
	 */
	public function of(IUser $user, File $photo, LookalikeScope $scope, \Closure $proceed): array {
		$fileId = $photo->getId();
		$overrides = $this->kinds->overrides($user->getUID());
		$copies = $this->finder->groupOf($user, $photo, $this->spot, $overrides, $proceed);
		$scopeFolders = $this->folders->of($user, $photo, $scope);
		$parts = $scopeFolders['parts'];
		$inScope = array_replace([], ...array_values($parts));
		$ownId = $photo->getParent()->getId();
		$leads = $this->leads($user->getUID(), [$ownId => $inScope[$ownId] ?? '']);
		$shown = self::leadOf($leads, $fileId);
		$shownHash = $this->hashes(array_intersect_key($leads, [$shown => true]))[$shown] ?? null;
		$excluded = array_flip([$shown, ...array_map(static fn (DuplicateCopy $copy): int => $copy->lead, $copies->group->copies ?? [])]);
		$photos = [];
		$bits = [];
		$close = [];
		$notCompared = $shownHash === null && !isset($inScope[$ownId], $leads[$shown]) ? 1 : 0;
		$unhashedFolders = [];
		$rest = array_chunk(array_diff_key($inScope, [$ownId => '']), self::FOLDERS_AT_ONCE, true);
		foreach (isset($inScope[$ownId]) ? [[$ownId => $inScope[$ownId]], ...$rest] : $rest as $folders) {
			$proceed();
			$leads = isset($folders[$ownId]) ? $leads : $this->leads($user->getUID(), $folders);
			$hashes = $this->hashes($leads);
			$found = $shownHash === null ? [] : SimilarPhotos::of($shownHash, array_diff_key($hashes, $excluded));
			$bits += $found;
			$close += array_intersect_key($leads, $found);
			foreach ($leads as $lead => $file) {
				$photos[$file['parent']] = ($photos[$file['parent']] ?? 0) + 1;
				if (!isset($hashes[$lead])) {
					$notCompared++;
					$unhashedFolders[$file['parent']] = $folders[$file['parent']];
				}
			}
			$leads = [];
		}
		return [
			'fileId' => $fileId,
			'lead' => $shown,
			'copies' => $this->listedCopies($user, $copies, $overrides),
			'notChecked' => $copies->notChecked,
			'similar' => $this->similar($user->getUID(), $shown, SimilarPhotos::sorted($bits), $close, $inScope, $overrides, $parts),
			'notCompared' => $notCompared,
			'unhashedFolders' => $this->runnableFolders($user, $unhashedFolders),
			'unreadable' => $scopeFolders['unreadable'],
			'scope' => array_map(static fn (array $part): array => ['folders' => count($part), 'photos' => array_sum(array_intersect_key($photos, $part))], $parts),
		];
	}

	/**
	 * The current visual hashes of `$leads` by file id.
	 * @param array<int, Lead> $leads
	 * @return array<int, string>
	 * @throws \OCP\DB\Exception
	 */
	private function hashes(array $leads): array {
		return array_map(static fn (VisualHash $hash): string => $hash->hash, array_filter(
			$this->visualHashes->find(array_keys($leads)),
			static fn (VisualHash $hash): bool => $hash->etag === $leads[$hash->fileId]['etag'] && $hash->method === DifferenceHash::METHOD,
		));
	}

	/**
	 * The folders among `$folders` that lie inside a library root, sorted.
	 * @param array<int, string> $folders the paths below the user's files by id
	 * @return list<string>
	 */
	private function runnableFolders(IUser $user, array $folders): array {
		/** @var mixed $roots */
		$roots = $this->settings->get($user)->libraryRoots ?? [];
		$inside = array_values(array_filter(array_map(static fn (string $path): string => "/$path", $folders), static fn (string $path): bool => LibraryRootPaths::insideAny($path, $roots)));
		sort($inside);
		return $inside;
	}

	/**
	 * The lead file of every picture directly in the folders `$paths`, by its file id.
	 * @param array<int, string> $paths
	 * @return array<int, Lead>
	 * @throws \OCP\DB\Exception
	 */
	private function leads(string $userId, array $paths): array {
		$rows = [...$this->files->hashFiles(array_keys($paths)), ...$this->files->sidecarFiles(array_keys($paths))];
		$files = array_combine(array_column($rows, 'fileId'), array_map(static fn (array $file): array => $file + ['folder' => $paths[$file['parent']]], $rows));
		$extensions = $this->settings->pairing($userId);
		$leads = [];
		foreach (PictureGroups::of(array_map(static fn (array $file): string => '/' . $file['parent'] . '/' . $file['name'], $files), $extensions, null) as $picture) {
			$draft = CopyDrafts::of($picture, $files, $extensions);
			$photoIds = array_column(array_filter($draft, static fn (array $file): bool => $file['role'] !== DuplicateCopy::SIDECAR), 'fileId');
			$sidecarIds = array_column(array_filter($draft, static fn (array $file): bool => $file['role'] === DuplicateCopy::SIDECAR), 'fileId');
			if ($draft !== []) {
				$lead = $files[$draft[0]['fileId']];
				$leads[$lead['fileId']] = ['fileId' => $lead['fileId'], 'parent' => $lead['parent'], 'name' => $lead['name'], 'size' => $lead['size'], 'etag' => $lead['etag'], 'folder' => $lead['folder'], 'members' => $photoIds, 'sidecarIds' => $sidecarIds];
			}
		}
		return $leads;
	}

	/**
	 * The lead of the picture that holds `$fileId`, the file itself when none does.
	 * @param array<int, Lead> $leads
	 */
	private static function leadOf(array $leads, int $fileId): int {
		foreach ($leads as $lead => $file) {
			if (in_array($fileId, $file['members'], true)) {
				return $lead;
			}
		}
		return $fileId;
	}

	/**
	 * The group as the listing answers it, each copy with its folder's kind and id; null without one.
	 * @param array<int, FolderKind> $overrides
	 * @return ?array<string, mixed>
	 */
	private function listedCopies(IUser $user, PhotoCopies $copies, array $overrides): ?array {
		if ($copies->group === null) {
			return null;
		}
		$listed = $copies->group->withKept($this->kept->of($user, $copies->group->copies))->jsonSerialize();
		$listed['copies'] = array_map(static fn (array $copy): array => $copy + [
			'kind' => self::kind($copies->folders[$copy['folder']] ?? null, $copy['folder'], $overrides)->value,
			'folderId' => $copies->folders[$copy['folder']] ?? null,
		], $listed['copies']);
		return $listed;
	}

	/**
	 * The similar photos with their folder's kind, lock and done status, their time offset and series.
	 * @param array<int, int> $close the distance by lead, in answer order
	 * @param array<int, Lead> $leads
	 * @param array<int, string> $paths the folders by id
	 * @param array<int, FolderKind> $overrides
	 * @param array<string, array<int, string>> $parts the scope's folders by part
	 * @return list<Similar>
	 * @throws \OCP\DB\Exception
	 */
	private function similar(string $userId, int $shown, array $close, array $leads, array $paths, array $overrides, array $parts): array {
		if ($close === []) {
			return [];
		}
		$facts = $this->facts->of([$shown, ...array_keys($close)]);
		$folderIds = array_values(array_unique(array_map(static fn (int $lead): int => $leads[$lead]['parent'], array_keys($close))));
		$byPath = array_combine(array_map(static fn (int $id): string => $paths[$id], $folderIds), $folderIds);
		$locked = $this->locks->locked($userId, $byPath, $overrides);
		$done = $this->done->find($folderIds);
		$similar = [];
		foreach ($close as $lead => $bits) {
			$folder = $leads[$lead]['parent'];
			$offset = SimilarPhotos::offset($facts[$shown]['captureTime'], $facts[$lead]['captureTime']);
			$similar[] = [
				'fileId' => $lead,
				'name' => $leads[$lead]['name'],
				'folder' => $paths[$folder],
				'bits' => $bits,
				'offset' => $offset,
				'series' => SimilarPhotos::series($facts[$shown]['camera'], $facts[$lead]['camera'], $offset),
				'kind' => self::kind($folder, $paths[$folder], $overrides)->value,
				'locked' => isset($locked[$paths[$folder]]),
				'done' => isset($done[$folder]),
				'part' => self::partOf($folder, $parts),
				'etag' => $leads[$lead]['etag'],
				'members' => $leads[$lead]['members'],
				'sidecarIds' => $leads[$lead]['sidecarIds'],
			];
		}
		return $similar;
	}

	/**
	 * The scope part that holds the folder; a similar photo always lies in one.
	 * @param array<string, array<int, string>> $parts
	 */
	private static function partOf(int $folderId, array $parts): string {
		foreach ($parts as $part => $folders) {
			if (isset($folders[$folderId])) {
				return $part;
			}
		}
		throw new \LogicException("Folder $folderId lies in no scope part.");
	}

	/** @param array<int, FolderKind> $overrides */
	private static function kind(?int $folderId, string $path, array $overrides): FolderKind {
		return ($folderId === null ? null : $overrides[$folderId] ?? null) ?? FolderKindDetector::detect($path);
	}
}
