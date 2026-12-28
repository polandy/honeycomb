<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Folder;

use OCA\Honeycomb\Domain\FolderDone;
use OCA\Honeycomb\Domain\FolderSummary;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\Domain\PairingExtensions;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\RemovableRaws;
use OCA\Honeycomb\Domain\Store\FlagStore;
use OCA\Honeycomb\Domain\Store\FolderDoneStore;
use OCA\Honeycomb\Domain\Store\FolderSummaryStore;
use OCA\Honeycomb\Domain\Store\LibraryFiles;
use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\LibraryRoot;
use OCA\Honeycomb\Service\Listing\CaptureTimes;
use OCA\Honeycomb\Service\Listing\RawHeaderBackfill;
use OCA\Honeycomb\Service\Stats\StatsDay;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Constants;
use OCP\Files\Folder;
use OCP\IUser;

/** Scans the folders of a library root into summaries and lists them with the user's live decisions (FOLDERS-005). */
final class LibraryFolderService {
	/** Folders a scan takes per call. */
	public const int SCAN_BATCH = 50;
	/** The largest and the default page of the list. */
	public const int MAX_LIMIT = 200;
	private const string NUMBER = '/^\d+$/';
	/** Goes before a summary's etag; raise it when a scan counts differently, so every summary is taken again. */
	private const string SUMMARY_REVISION = 'v3:';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private LibraryRoot $roots,
		private LibraryFiles $files,
		private FolderSummaryStore $summaries,
		private FolderDoneStore $done,
		private CaptureTimes $captureTimes,
		private RawHeaderBackfill $backfill,
		private ITimeFactory $time,
		private StatsDay $day,
		private FlagStore $flags,
	) {
	}

	/**
	 * Summarises the next batch of folders below `$root` without a fresh summary, in path order.
	 * @return array{scanning: array{done: int, total: int}}
	 * @throws InvalidRequestException for a root outside the user's own storage
	 * @throws FolderNotReadableException when the user may not read the root
	 */
	public function scan(IUser $user, string $root): array {
		$folders = $this->files->folders($this->roots->own($user, $root));
		$summaries = $this->summaries->find(array_map(static fn (LibraryFolder $folder): int => $folder->fileId, $folders));
		$stale = array_values(array_filter($folders, static fn (LibraryFolder $folder): bool => !self::isFresh($folder, $summaries)));
		usort($stale, static fn (LibraryFolder $a, LibraryFolder $b): int => strcmp($a->path, $b->path));
		$batch = array_slice($stale, 0, self::SCAN_BATCH);
		if ($batch !== []) {
			$this->summaries->replace($this->summarise($user, $batch, $this->day->zone($user)));
		}
		return ['scanning' => ['done' => count($folders) - count($stale) + count($batch), 'total' => count($folders)]];
	}

	/**
	 * One page, by file id, of the folders below `$root` that have a summary with photos.
	 * @return array{folders: list<array<string, mixed>>, nextCursor: ?int, withoutPhotos: int, scanning: ?array{done: int, total: int}}
	 * @throws InvalidRequestException for a root outside the user's own storage, or a malformed page
	 * @throws FolderNotReadableException when the user may not read the root
	 */
	public function list(IUser $user, string $root, string $after, string $limit): array {
		$afterId = self::number($after, 0, 'cursor');
		$pageSize = self::number($limit, self::MAX_LIMIT, 'limit');
		if ($pageSize < 1 || $pageSize > self::MAX_LIMIT) {
			throw InvalidRequestException::because(Reason::BadValue, 'limit must be from 1 to ' . self::MAX_LIMIT);
		}
		$rootPath = LibraryRoot::path($root);
		$folders = $this->files->folders($this->roots->own($user, $root));
		$summaries = $this->summaries->find(array_map(static fn (LibraryFolder $folder): int => $folder->fileId, $folders));
		$fresh = count(array_filter($folders, static fn (LibraryFolder $folder): bool => self::isFresh($folder, $summaries)));
		$listed = array_values(array_filter($folders, static fn (LibraryFolder $folder): bool => $folder->fileId > $afterId && ($summaries[$folder->fileId]->photos ?? 0) > 0));
		usort($listed, static fn (LibraryFolder $a, LibraryFolder $b): int => $a->fileId <=> $b->fileId);
		$page = array_slice($listed, 0, $pageSize);
		$ids = array_map(static fn (LibraryFolder $folder): int => $folder->fileId, $page);
		$done = $ids === [] ? [] : $this->done->find($ids);
		$decisions = $ids === [] ? [] : FolderDecisions::of($this->files->decisionRows($user->getUID(), $ids));
		$raws = $this->removableRaws($page, $done);
		return [
			'folders' => array_map(fn (LibraryFolder $folder): array => self::row($rootPath, $folder, $summaries[$folder->fileId], $decisions[$folder->fileId] ?? null, $done[$folder->fileId] ?? null, $raws[$folder->fileId] ?? [0, 0]), $page),
			'nextCursor' => count($listed) > $pageSize ? $listed[$pageSize - 1]->fileId : null,
			'withoutPhotos' => count(array_filter($folders, static fn (LibraryFolder $folder): bool => isset($summaries[$folder->fileId]) && $summaries[$folder->fileId]->photos === 0)),
			'scanning' => $fresh === count($folders) ? null : ['done' => $fresh, 'total' => count($folders)],
		];
	}

	/**
	 * Refuses a candidate root that is no folder of the user's own storage, whatever the library roots.
	 * @throws InvalidRequestException
	 * @throws FolderNotReadableException
	 */
	public function checkRoot(IUser $user, string $root): void {
		$this->roots->own($user, $root);
	}

	/**
	 * The summaries of `$folders`, at the etags they were listed with, queueing the header read of their RAW files without the key (LISTING-004.15), their shot days in `$zone`.
	 * @param non-empty-list<LibraryFolder> $folders
	 * @return list<FolderSummary>
	 */
	private function summarise(IUser $user, array $folders, \DateTimeZone $zone): array {
		$byFolder = [];
		$ids = array_map(static fn (LibraryFolder $folder): int => $folder->fileId, $folders);
		$photos = $this->files->photoFiles($ids);
		$sidecars = [];
		foreach ($this->files->sidecarFiles($ids) as $sidecar) {
			$sidecars[$sidecar['parent']][] = ['fileId' => $sidecar['fileId'], 'name' => $sidecar['name']];
		}
		$this->backfill->queueRows($user, $photos);
		$times = $this->captureTimes->of(array_column($photos, 'fileId'));
		foreach ($photos as $photo) {
			$byFolder[$photo['parent']][] = ['fileId' => $photo['fileId'], 'name' => $photo['name'], 'size' => $photo['size'], 'mtime' => $photo['mtime'], 'captureTime' => $times[$photo['fileId']] ?? null];
		}
		$now = $this->time->getTime();
		$extensions = PairingExtensions::defaults();
		return array_map(static function (LibraryFolder $folder) use ($byFolder, $sidecars, $now, $extensions, $zone): FolderSummary {
			$tally = FolderTally::of($byFolder[$folder->fileId] ?? [], $extensions, $zone);
			return new FolderSummary($folder->fileId, self::summaryEtag($folder), $tally['photos'], $tally['bytes'], $tally['rawBytes'], $tally['bursts'], $tally['oldest'], $tally['newest'], $tally['lastActivity'], $now, FolderPreviews::pick($byFolder[$folder->fileId] ?? [], $extensions, $sidecars[$folder->fileId] ?? []), $tally['shotDays']);
		}, $folders);
	}

	/**
	 * The RAWs *Remove RAWs* may take of each done, rateable folder of the page, and their bytes; other folders have none (FOLDERS-005.33).
	 * @param list<LibraryFolder> $page
	 * @param array<int, FolderDone> $done
	 * @return array<int, array{int, int}>
	 * @throws \OCP\DB\Exception
	 */
	private function removableRaws(array $page, array $done): array {
		$ids = array_values(array_map(static fn (LibraryFolder $folder): int => $folder->fileId, array_filter($page, static fn (LibraryFolder $folder): bool => isset($done[$folder->fileId]) && ($folder->permissions & Constants::PERMISSION_UPDATE) !== 0)));
		if ($ids === []) {
			return [];
		}
		$paths = [];
		$sizes = [];
		foreach ($this->files->photoFiles($ids) as $file) {
			$paths[$file['parent']][$file['fileId']] = $file['parent'] . '/' . $file['name'];
			$sizes[$file['fileId']] = $file['size'];
		}
		$rows = $sizes === [] ? [] : $this->flags->find(array_keys($sizes));
		$extensions = PairingExtensions::defaults();
		return array_map(static fn (array $folder): array => RemovableRaws::count($folder, $rows, $sizes, $extensions), $paths);
	}

	/**
	 * @param ?array{picked: int, rejected: int, doneUnflagged: int} $decisions
	 * @param array{int, int} $raws the removable RAWs and their bytes
	 * @return array<string, mixed>
	 */
	private static function row(string $rootPath, LibraryFolder $folder, FolderSummary $summary, ?array $decisions, ?FolderDone $done, array $raws): array {
		return [
			'fileId' => $folder->fileId,
			'root' => $rootPath,
			'path' => $rootPath === '/' ? ($folder->path === '' ? '/' : $folder->path) : $rootPath . $folder->path,
			'photos' => $summary->photos,
			'bytes' => $summary->bytes,
			'rawBytes' => $summary->rawBytes,
			'rawRemovable' => $raws[0],
			'rawRemovableBytes' => $raws[1],
			'bursts' => $summary->bursts,
			'oldest' => $summary->oldest,
			'newest' => $summary->newest,
			'lastActivity' => $summary->lastActivity,
			'previews' => $summary->previews,
			'scannedAt' => $summary->scannedAt,
			'shotDays' => array_map(static fn (string $day, int $photos): array => ['day' => $day, 'photos' => $photos], array_keys($summary->shotDays), array_values($summary->shotDays)),
			'picked' => $decisions['picked'] ?? 0,
			'rejected' => $decisions['rejected'] ?? 0,
			'undecided' => FolderUndecided::of($summary->photos, $decisions, $done),
			'unflagged' => FolderUndecided::unflagged($summary->photos, $decisions),
			'permissions' => $folder->permissions,
			'done' => $done === null ? null : ['by' => $done->userId, 'at' => $done->doneAt, 'photos' => $done->photos, 'rawsKeptAt' => $done->rawsKeptAt],
		];
	}

	/** @param array<int, FolderSummary> $summaries */
	private static function isFresh(LibraryFolder $folder, array $summaries): bool {
		return ($summaries[$folder->fileId] ?? null)?->etag === self::summaryEtag($folder);
	}

	/** The folder's etag under the current revision, cut to the column's length. */
	private static function summaryEtag(LibraryFolder $folder): string {
		return substr(self::SUMMARY_REVISION . $folder->etag, 0, VisualHash::MAX_ETAG_LENGTH);
	}

	/** @throws InvalidRequestException */
	private static function number(string $value, int $default, string $name): int {
		if ($value === '') {
			return $default;
		}
		if (preg_match(self::NUMBER, $value) !== 1) {
			throw InvalidRequestException::because(Reason::BadValue, "$name must be a whole number");
		}
		return (int)$value;
	}
}
