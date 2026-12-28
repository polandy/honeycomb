<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\Store\VisualHashStore;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IUser;
use OCP\Security\ISecureRandom;

/**
 * The scan's work: starts a scan, runs a bounded chunk of it in passes, stops it, and keeps the user's choices (SELFOLDERS-002, 003); `ScanRuns` says who works on it when.
 * @psalm-import-type Status from ScanReport
 * @psalm-import-type Latest from ScanReport
 */
final readonly class ScanService {
	/** Files one run reads at most (SELFOLDERS-002 *Chunks*). */
	public const int CHUNK = 100;
	/** Seconds after which a run starts no further file. */
	public const int BUDGET_SECONDS = 10;
	public const int MAX_FOLDERS = 200;
	public const string LIBRARY = 'library';
	public const string COPIES = 'copies';
	public const string MATCH = 'match';
	private const int SCAN_ID_LENGTH = 20;
	private const int TRIP_LENGTH = 200;
	private const array PAIR_FLAGS = ['excluded', 'notACopy'];

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private ScanStore $store,
		private ScanListing $listing,
		private PhotoReader $reader,
		private ITimeFactory $time,
		private ISecureRandom $random,
		private VisualHashStore $visualHashes,
		private int $chunk = self::CHUNK,
	) {
	}

	/**
	 * Starts a scan of the folders; answers its id, the copy count and every pass with its count.
	 * @return Status
	 * @throws InvalidRequestException for no folder, more than 200, a repeated id or one that is no folder of the user
	 */
	public function start(IUser $user, mixed $folders): array {
		$folderIds = self::folderIds($folders);
		$paths = $this->listing->folders($user, $folderIds);
		$copies = $this->listing->copies($user, $paths);
		$library = $this->listing->library($user, $copies->folderIds);
		$userId = $user->getUID();
		$scanId = $this->random->generate(self::SCAN_ID_LENGTH, ISecureRandom::CHAR_ALPHANUMERIC);
		$this->store->replaceFiles($userId, [...$copies->rows, ...$library]);
		$this->store->keepPairs($userId, array_keys(self::pictures($copies->rows)));
		$this->store->startScan($userId, $scanId, $paths, $this->time->getTime());
		return $this->report()->status($userId, $scanId);
	}

	/**
	 * Where the scan stands.
	 * @return Status
	 * @throws ScanNotFoundException for a scan that is not the user's last
	 */
	public function status(IUser $user, string $scanId): array {
		return $this->report()->status($user->getUID(), $scanId);
	}

	/**
	 * Works on the current pass for at most one chunk and answers the status; nothing happens to a stopped or finished scan.
	 * @return Status
	 * @throws ScanNotFoundException
	 */
	public function run(IUser $user, string $scanId): array {
		$userId = $user->getUID();
		$scan = $this->scan($userId, $scanId);
		if (!$scan->stopped && $scan->pass !== FolderRow::DONE) {
			(new ScanChunk($this->store, $this->reader, new StoredVisualHashes($this->visualHashes), $user, $scanId, $this->chunk, $this->time, self::BUDGET_SECONDS))->work($scan->pass);
		}
		return $this->report()->status($userId, $scanId);
	}

	/**
	 * Stops the scan between chunks; the folders matched so far stay.
	 * @return Status
	 * @throws ScanNotFoundException
	 */
	public function stop(IUser $user, string $scanId): array {
		$userId = $user->getUID();
		$this->scan($userId, $scanId);
		$this->store->stop($userId, $scanId);
		return $this->report()->status($userId, $scanId);
	}

	/**
	 * The last scan: its status, its folders and the facts of every copy matched (SELFOLDERS-002 `GET …/scans/latest`).
	 * @return Latest
	 */
	public function latest(IUser $user): array {
		return $this->report()->latest($user->getUID());
	}

	/**
	 * Sets *Exclude* or *Not a copy* of a matched copy (SELFOLDERS-003.7, 003.8).
	 * @param array<array-key, mixed> $flags
	 * @throws InvalidRequestException for no flag, an unknown one, a value that is no boolean or a copy the user has not
	 */
	public function setPair(IUser $user, int $copyId, array $flags): void {
		if ($flags === [] || array_diff(array_keys($flags), self::PAIR_FLAGS) !== []) {
			throw InvalidRequestException::because(Reason::UnknownName, 'the flags are excluded and notACopy');
		}
		$excluded = self::flag($flags, 'excluded');
		$notACopy = self::flag($flags, 'notACopy');
		if (!$this->store->setPairFlags($user->getUID(), $copyId, $excluded, $notACopy)) {
			throw InvalidRequestException::because(Reason::BadFileId, "no copy $copyId");
		}
	}

	/**
	 * Sets a folder's tick, its trip or its kind (SELFOLDERS-003.3, 003.10, 003.13).
	 * @param array<array-key, mixed> $changes
	 * @throws InvalidRequestException for no change, an invalid trip or kind, or a folder the user has not scanned
	 */
	public function setFolder(IUser $user, int $folderId, array $changes): void {
		if ($changes === [] || array_diff(array_keys($changes), ['included', 'trip', 'kind']) !== []) {
			throw InvalidRequestException::because(Reason::UnknownName, 'the changes are included, trip and kind');
		}
		$included = self::flag($changes, 'included');
		$trip = array_key_exists('trip', $changes) ? self::trip($changes['trip']) : null;
		$kind = array_key_exists('kind', $changes) ? self::kind($changes['kind']) : null;
		if (!$this->store->updateFolder($user->getUID(), $folderId, $included, $trip, $kind)) {
			throw InvalidRequestException::because(Reason::BadFileId, "no folder $folderId");
		}
	}

	/**
	 * The rows of each picture by its id.
	 * @param list<FileRow> $rows
	 * @return array<int, list<FileRow>>
	 */
	public static function pictures(array $rows): array {
		$pictures = [];
		foreach ($rows as $row) {
			$pictures[$row->pictureId][] = $row;
		}
		return $pictures;
	}

	private function report(): ScanReport {
		return new ScanReport($this->store);
	}

	/**
	 * A folder of the user's last scan, which holds its pass.
	 * @throws ScanNotFoundException for any other scan id
	 */
	public function scan(string $userId, string $scanId): FolderRow {
		foreach ($this->store->folders($userId) as $folder) {
			if ($folder->scanId === $scanId) {
				return $folder;
			}
		}
		throw new ScanNotFoundException("no scan $scanId");
	}

	/**
	 * @return list<int>
	 * @throws InvalidRequestException
	 */
	private static function folderIds(mixed $folders): array {
		if (!is_array($folders) || !array_is_list($folders) || $folders === []) {
			throw InvalidRequestException::because(Reason::NotAList, 'folders is a list of folder ids');
		}
		if (count($folders) > self::MAX_FOLDERS) {
			throw InvalidRequestException::because(Reason::TooMany, 'at most 200 folders');
		}
		$ids = [];
		/** @var mixed $folder */
		foreach ($folders as $folder) {
			if (!is_int($folder) || $folder <= 0) {
				throw InvalidRequestException::because(Reason::BadFileId, 'a folder id is a positive integer');
			}
			$ids[] = $folder;
		}
		if (count(array_unique($ids)) !== count($ids)) {
			throw InvalidRequestException::because(Reason::Duplicate, 'a folder is named twice');
		}
		return $ids;
	}

	/**
	 * @param array<array-key, mixed> $values
	 * @throws InvalidRequestException
	 */
	private static function flag(array $values, string $name): ?bool {
		if (!array_key_exists($name, $values)) {
			return null;
		}
		$value = $values[$name];
		if (!is_bool($value)) {
			throw InvalidRequestException::because(Reason::BadValue, "$name is a boolean");
		}
		return $value;
	}

	/** A single tag name (XMP-004): not blank, no `/`, no `|`. @throws InvalidRequestException */
	private static function trip(mixed $trip): string {
		$trip = is_string($trip) ? trim($trip) : '';
		if ($trip === '' || strlen($trip) > self::TRIP_LENGTH || str_contains($trip, '/') || str_contains($trip, '|')) {
			throw InvalidRequestException::because(Reason::BadValue, 'the trip is a single tag name');
		}
		return $trip;
	}

	/** One of the folder kinds (SELFOLDERS-003.13). @throws InvalidRequestException */
	private static function kind(mixed $kind): string {
		if (!is_string($kind) || !in_array($kind, CandidateName::FOLDER_KINDS, true)) {
			throw InvalidRequestException::because(Reason::BadValue, 'the kind is selection or slideshow');
		}
		return $kind;
	}
}
