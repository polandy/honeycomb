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
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private DuplicateFinder $finder,
		private HashSource $spot,
		private LookalikeFolders $folders,
		private LibraryFiles $files,
		private VisualHashStore $visualHashes,
		private PhotoFacts $facts,
		private SettingsService $settings,
		private FolderKindStore $kinds,
		private FolderLocks $locks,
		private FolderDoneStore $done,
	) {
	}

	/**
	 * The copies of `$photo` from every library root and its similar photos in `$scope`.
	 * @return Answer
	 * @throws \OCP\Files\NotFoundException when a folder vanished while it was read
	 * @throws \OCP\DB\Exception
	 */
	public function of(IUser $user, File $photo, LookalikeScope $scope): array {
		$fileId = $photo->getId();
		$overrides = $this->kinds->overrides($user->getUID());
		$copies = $this->finder->groupOf($user, $fileId, $this->spot, $overrides);
		$scopeFolders = $this->folders->of($user, $photo, $scope);
		$ownId = $photo->getParent()->getId();
		$paths = array_replace([$ownId => ''], ...array_values($scopeFolders['parts']));
		$leads = $this->leads($user->getUID(), $paths);
		$shown = self::leadOf($leads, $fileId);
		$hashes = array_map(static fn (VisualHash $hash): string => $hash->hash, array_filter(
			$this->visualHashes->find(array_keys($leads)),
			static fn (VisualHash $hash): bool => $hash->etag === $leads[$hash->fileId]['etag'] && $hash->method === DifferenceHash::METHOD,
		));
		$scoped = array_filter($leads, static fn (array $lead): bool => self::inParts($lead['parent'], $scopeFolders['parts']));
		$excluded = array_flip([$shown, ...array_map(static fn (DuplicateCopy $copy): int => $copy->lead, $copies->group->copies ?? [])]);
		$candidates = array_diff_key(array_intersect_key($hashes, $scoped), $excluded);
		$close = isset($hashes[$shown]) ? SimilarPhotos::of($hashes[$shown], $candidates) : [];
		$unhashed = array_diff_key($scoped + [$shown => true], $hashes);
		return [
			'fileId' => $fileId,
			'lead' => $shown,
			'copies' => $this->listedCopies($copies, $overrides),
			'notChecked' => $copies->notChecked,
			'similar' => $this->similar($user->getUID(), $shown, $close, $leads, $paths, $overrides, $scopeFolders['parts']),
			'notCompared' => count($unhashed),
			'unhashedFolders' => $this->runnableFolders($user, $unhashed, $leads, array_replace([], ...array_values($scopeFolders['parts']))),
			'unreadable' => $scopeFolders['unreadable'],
			'scope' => array_map(static fn (array $part): array => ['folders' => count($part), 'photos' => count(array_filter($scoped, static fn (array $lead): bool => isset($part[$lead['parent']])))], $scopeFolders['parts']),
		];
	}

	/**
	 * The paths of the folders of the pictures without a hash, sorted, those inside a library root only.
	 * @param array<int, mixed> $unhashed the leads by file id
	 * @param array<int, Lead> $leads
	 * @param array<int, string> $real the scope's folders by id
	 * @return list<string>
	 */
	private function runnableFolders(IUser $user, array $unhashed, array $leads, array $real): array {
		/** @var mixed $roots */
		$roots = $this->settings->get($user)->libraryRoots ?? [];
		$folders = [];
		foreach (array_intersect_key($leads, $unhashed) as $lead) {
			if (isset($real[$lead['parent']])) {
				$folders['/' . $real[$lead['parent']]] = true;
			}
		}
		$inside = array_filter(array_keys($folders), fn (string $path): bool => LibraryRootPaths::insideAny($path, $roots));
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

	/** @param array<string, array<int, string>> $parts */
	private static function inParts(int $folderId, array $parts): bool {
		foreach ($parts as $part) {
			if (isset($part[$folderId])) {
				return true;
			}
		}
		return false;
	}

	/**
	 * The group as the listing answers it, each copy with its folder's kind and id; null without one.
	 * @param array<int, FolderKind> $overrides
	 * @return ?array<string, mixed>
	 */
	private function listedCopies(PhotoCopies $copies, array $overrides): ?array {
		if ($copies->group === null) {
			return null;
		}
		$listed = $copies->group->jsonSerialize();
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
