<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Duplicates;

use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\CopyDrafts;
use OCA\Honeycomb\Domain\CopyFacts;
use OCA\Honeycomb\Domain\DifferenceHash;
use OCA\Honeycomb\Domain\DuplicateCopy;
use OCA\Honeycomb\Domain\DuplicateGroup;
use OCA\Honeycomb\Domain\DuplicateGroups;
use OCA\Honeycomb\Domain\DuplicateLibrary;
use OCA\Honeycomb\Domain\DuplicateLinks;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\PairRule;
use OCA\Honeycomb\Domain\PictureGroups;
use OCA\Honeycomb\Domain\Store\ContentHashStore;
use OCA\Honeycomb\Domain\Store\DuplicateDismissalStore;
use OCA\Honeycomb\Domain\Store\FlagStore;
use OCA\Honeycomb\Domain\Store\FolderKindStore;
use OCA\Honeycomb\Domain\Store\LibraryFiles;
use OCA\Honeycomb\Domain\Store\VisualHashStore;
use OCA\Honeycomb\Domain\Store\XmpCacheStore;
use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\Domain\XmpCacheRow;
use OCA\Honeycomb\Domain\XmpReadState;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\LibraryRoot;
use OCA\Honeycomb\Service\Listing\PhotoFacts;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCP\IUser;

/**
 * Finds the duplicate groups of the user's library roots from the stored hashes, reading no file (DUPLICATES-002, ADR 0097).
 * @psalm-import-type CopyFile from DuplicateCopy
 * @psalm-import-type LibraryFile from CopyDrafts
 */
final class DuplicateFinder {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private SettingsService $settings,
		private LibraryRoot $roots,
		private LibraryFiles $files,
		private ContentHashStore $contentHashes,
		private VisualHashStore $visualHashes,
		private FlagStore $flags,
		private XmpCacheStore $xmp,
		private PhotoFacts $facts,
		private DuplicateDismissalStore $dismissals,
		private FolderKindStore $kinds,
		private PairRules $rules,
	) {
	}

	/**
	 * The groups of the copies at or below `$path`, of every library root when it is empty, without the groups the user dismissed.
	 * @return list<DuplicateGroup>
	 * @throws \OCP\DB\Exception
	 */
	public function groups(IUser $user, string $path): array {
		return $this->library($user, $path)->groups;
	}

	/**
	 * The groups of `groups()` with the folders scanned and each folder's number of pictures (DUPLICATES-008), `$draft` in place of its pair's rule.
	 * @throws \OCP\DB\Exception
	 */
	public function library(IUser $user, string $path, ?PairRule $draft = null): DuplicateLibrary {
		$scan = $this->copies($user, $path === '' ? '/' : LibraryRoot::path($path));
		$shortlist = array_flip(DuplicateLinks::shortlist($scan['copies']));
		$copies = array_values(array_filter($scan['copies'], static fn (DuplicateCopy $copy): bool => isset($shortlist[$copy->lead])));
		$dismissed = array_flip($this->dismissals->fingerprints($user->getUID()));
		$overrides = $this->kinds->overrides($user->getUID());
		$rules = $this->rules->rules($user, $scan['folders'], $overrides, $draft);
		$groups = array_values(array_filter(
			DuplicateGroups::of($this->withFacts($user->getUID(), $copies), $rules),
			static fn (DuplicateGroup $group): bool => !isset($dismissed[$group->id]),
		));
		return new DuplicateLibrary($groups, $scan['folders'], $scan['pictures'], $rules, $overrides);
	}

	/**
	 * The copies in the folders of the library roots at or below `$scope` whose lead has a current hash, the folder ids by path and their pictures.
	 * @return array{copies: list<DuplicateCopy>, folders: array<string, int>, pictures: array<string, int>}
	 * @throws \OCP\DB\Exception
	 */
	private function copies(IUser $user, string $scope): array {
		$folders = $this->folders($user, $scope);
		$scan = $this->pictures($user, $folders);
		[$contents, $visuals] = $this->current($scan['drafts'], $scan['files']);
		return ['copies' => self::copiesOf($scan['drafts'], $scan['files'], $contents, $visuals), 'folders' => array_flip($folders), 'pictures' => $scan['pictures']];
	}

	/**
	 * The pictures of `$folders` as copy drafts, their files and each folder's number of pictures.
	 * @param array<int, string> $folders the folders' paths by id
	 * @return array{drafts: list<non-empty-list<CopyFile>>, files: array<int, LibraryFile>, pictures: array<string, int>}
	 * @throws \OCP\DB\Exception
	 */
	public function pictures(IUser $user, array $folders): array {
		if ($folders === []) {
			return ['drafts' => [], 'files' => [], 'pictures' => []];
		}
		$files = [];
		foreach ([...$this->files->hashFiles(array_keys($folders)), ...$this->files->sidecarFiles(array_keys($folders))] as $file) {
			$files[$file['fileId']] = $file + ['folder' => $folders[$file['parent']]];
		}
		$extensions = $this->settings->pairing($user->getUID());
		$pictures = PictureGroups::of(array_map(static fn (array $file): string => '/' . $file['folder'] . '/' . $file['name'], $files), $extensions, null);
		$drafts = [];
		$counts = [];
		foreach ($pictures as $picture) {
			$draft = CopyDrafts::of($picture, $files, $extensions);
			if ($draft !== []) {
				$drafts[] = $draft;
				$folder = $files[$draft[0]['fileId']]['folder'];
				$counts[$folder] = ($counts[$folder] ?? 0) + 1;
			}
		}
		return ['drafts' => $drafts, 'files' => $files, 'pictures' => $counts];
	}

	/**
	 * The stored content and visual hashes (method 1) of the drafts' leads that are of each lead's current etag.
	 * @param list<non-empty-list<CopyFile>> $drafts
	 * @param array<int, LibraryFile> $files
	 * @return array{array<int, ContentHash>, array<int, VisualHash>}
	 * @throws \OCP\DB\Exception
	 */
	public function current(array $drafts, array $files): array {
		$leads = array_map(static fn (array $draft): int => $draft[0]['fileId'], $drafts);
		$contents = array_filter($this->contentHashes->find($leads), static fn (ContentHash $hash): bool => $hash->etag === $files[$hash->fileId]['etag']);
		$visuals = array_filter($this->visualHashes->find($leads), static fn (VisualHash $hash): bool => $hash->etag === $files[$hash->fileId]['etag'] && $hash->method === DifferenceHash::METHOD);
		return [$contents, $visuals];
	}

	/**
	 * The drafts whose lead has a current content or visual hash, as copies.
	 * @param list<non-empty-list<CopyFile>> $drafts
	 * @param array<int, LibraryFile> $files
	 * @param array<int, ContentHash> $contents
	 * @param array<int, VisualHash> $visuals
	 * @return list<DuplicateCopy>
	 */
	public static function copiesOf(array $drafts, array $files, array $contents, array $visuals): array {
		$copies = [];
		foreach ($drafts as $draft) {
			$lead = $draft[0]['fileId'];
			if (isset($contents[$lead]) || isset($visuals[$lead])) {
				$copies[] = new DuplicateCopy($lead, $files[$lead]['folder'], $draft, ($contents[$lead] ?? null)?->sha256, ($visuals[$lead] ?? null)?->hash);
			}
		}
		return $copies;
	}

	/**
	 * The ids of the folders of the library roots at or below `$scope`, each with its path below the user's files.
	 * @return array<int, string>
	 * @throws \OCP\DB\Exception
	 */
	public function folders(IUser $user, string $scope): array {
		/** @var mixed $roots */
		$roots = $this->settings->get($user)->libraryRoots ?? [];
		$folders = [];
		/** @var mixed $root */
		foreach (is_array($roots) ? $roots : [] as $root) {
			if (!is_string($root)) {
				continue;
			}
			try {
				$rootFolder = $this->roots->own($user, $root);
			} catch (InvalidRequestException|FolderNotReadableException) {
				continue;
			}
			$rootPath = rtrim(LibraryRoot::path($root), '/');
			foreach ($this->files->folders($rootFolder) as $folder) {
				$path = $rootPath . $folder->path;
				if ($scope === '/' || $path === $scope || str_starts_with($path, $scope . '/')) {
					$folders[$folder->fileId] = ltrim($path, '/');
				}
			}
		}
		return $folders;
	}

	/**
	 * The copies with their lead's metadata, their photo files' flags, their files' current XMP cache rows and the current content hashes of the photo files beside their leads.
	 * @param list<DuplicateCopy> $copies
	 * @return list<DuplicateCopy>
	 * @throws \OCP\DB\Exception
	 */
	public function withFacts(string $userId, array $copies): array {
		if ($copies === []) {
			return [];
		}
		$facts = $this->facts->of(array_map(static fn (DuplicateCopy $copy): int => $copy->lead, $copies));
		$flags = $this->flags->find(array_merge(...array_map(static fn (DuplicateCopy $copy): array => $copy->photoIds(), $copies)));
		$etags = [];
		foreach ($copies as $copy) {
			foreach ($copy->files as $file) {
				$etags[$file['fileId']] = $file['etag'];
			}
		}
		$rows = array_filter($this->xmp->find($userId, array_keys($etags)), static fn (XmpCacheRow $row): bool => $row->state === XmpReadState::Read && $row->etag === $etags[$row->fileId]);
		$besides = $this->besides($copies, $etags);
		return array_map(static fn (DuplicateCopy $copy): DuplicateCopy => $copy->withFacts(CopyFacts::of(
			$facts[$copy->lead],
			array_values(array_intersect_key($flags, array_flip($copy->photoIds()))),
			array_values(array_intersect_key($rows, array_flip(array_column($copy->files, 'fileId')))),
		), array_intersect_key($besides, array_flip($copy->photoIds()))), $copies);
	}

	/**
	 * The stored content hashes of the current etag of the copies' photo files beside their leads, by file id.
	 * @param non-empty-list<DuplicateCopy> $copies
	 * @param array<int, string> $etags
	 * @return array<int, string>
	 * @throws \OCP\DB\Exception
	 */
	private function besides(array $copies, array $etags): array {
		$fileIds = array_merge(...array_map(static fn (DuplicateCopy $copy): array => array_values(array_diff($copy->photoIds(), [$copy->lead])), $copies));
		$hashes = $fileIds === [] ? [] : $this->contentHashes->find($fileIds);
		return array_map(static fn (ContentHash $hash): string => $hash->sha256, array_filter($hashes, static fn (ContentHash $hash): bool => $hash->etag === $etags[$hash->fileId]));
	}
}
