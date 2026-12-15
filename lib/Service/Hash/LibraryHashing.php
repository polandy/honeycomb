<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Hash;

use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\DifferenceHash;
use OCA\Honeycomb\Domain\HashPhase;
use OCA\Honeycomb\Domain\HashPlan;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\LibraryFolder;
use OCA\Honeycomb\Domain\Store\ContentHashStore;
use OCA\Honeycomb\Domain\Store\HashFailureStore;
use OCA\Honeycomb\Domain\Store\LibraryFiles;
use OCA\Honeycomb\Domain\Store\VisualHashStore;
use OCA\Honeycomb\Domain\VisualHash;
use OCA\Honeycomb\Service\Files\FolderNotReadableException;
use OCA\Honeycomb\Service\Files\LibraryRoot;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/** Hashes the photo files of one library root a bounded run at a time: content hashes of size collisions, then visual hashes; a failed file version is recorded and not taken again (DUPLICATES-001, ADR 0097, ADR 0110). */
final class LibraryHashing {
	/** Files one run takes at most. */
	public const int SLICE = 200;
	/** Seconds after which a run starts no further file. */
	public const int BUDGET_SECONDS = 60;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private LibraryRoot $roots,
		private LibraryFiles $files,
		private ContentHashStore $contentHashes,
		private VisualHashStore $visualHashes,
		private HashFailureStore $failures,
		private HashSource $source,
		private SettingsService $settings,
		private HashCursors $cursors,
		private ITimeFactory $time,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * Hashes the next files of `$root` that lack a current hash and answers whether some are left for another run.
	 * @throws InvalidRequestException for a root outside the user's own storage
	 * @throws FolderNotReadableException when the user may not read the root
	 * @throws \OCP\DB\Exception
	 */
	public function run(IUser $user, string $root): bool {
		$userId = $user->getUID();
		$folderIds = array_map(static fn (LibraryFolder $folder): int => $folder->fileId, $this->files->folders($this->roots->own($user, $root)));
		$files = $this->files->hashFiles($folderIds);
		$etags = array_column($files, 'etag', 'fileId');
		$extensions = $this->settings->pairing($userId);
		[$phase, $after] = $this->cursors->get($userId, $root);
		$started = $this->time->getTime();
		$taken = 0;
		while ($phase !== null) {
			foreach ($this->due($phase, HashPlan::of($phase, $files, $extensions), $etags, $after) as $fileId) {
				if ($taken === self::SLICE || $this->time->getTime() - $started >= self::BUDGET_SECONDS) {
					$this->cursors->set($userId, $root, $phase, $after);
					return true;
				}
				$this->hash($user, $phase, $fileId, $etags[$fileId] ?? '');
				$taken++;
				$after = $fileId;
			}
			$phase = $phase->next();
			$after = 0;
		}
		$this->cursors->clear($userId, $root);
		return false;
	}

	/**
	 * How many files each phase plans for `$root`, how many of them have a current hash or a recorded failure of their current etag, and the paths of the failed ones, in phase order (DUPLICATES-003).
	 * @return array<string, array{done: int, total: int, failedPaths: list<string>}>
	 * @throws InvalidRequestException for a root outside the user's own storage
	 * @throws FolderNotReadableException when the user may not read the root
	 * @throws \OCP\DB\Exception
	 */
	public function progress(IUser $user, string $root): array {
		$folders = $this->files->folders($this->roots->own($user, $root));
		$files = $this->files->hashFiles(array_map(static fn (LibraryFolder $folder): int => $folder->fileId, $folders));
		$etags = array_column($files, 'etag', 'fileId');
		$extensions = $this->settings->pairing($user->getUID());
		$progress = [];
		for ($phase = HashPhase::Content; $phase !== null; $phase = $phase->next()) {
			$planned = HashPlan::of($phase, $files, $extensions);
			$failed = $this->failed($phase, $planned, $etags);
			$progress[$phase->value] = [
				'done' => count($planned) - count($this->due($phase, $planned, $etags, 0)),
				'total' => count($planned),
				'failedPaths' => self::paths($root, $folders, $files, $failed),
			];
		}
		return $progress;
	}

	/**
	 * The planned file ids after `$after` with neither a current hash of the phase nor a recorded failure of their current etag.
	 * @param list<int> $planned
	 * @param array<int, string> $etags
	 * @return list<int>
	 */
	private function due(HashPhase $phase, array $planned, array $etags, int $after): array {
		$planned = array_values(array_filter($planned, static fn (int $fileId): bool => $fileId > $after));
		if ($planned === []) {
			return [];
		}
		$current = $phase === HashPhase::Content
			? array_filter($this->contentHashes->find($planned), static fn (ContentHash $hash): bool => $hash->etag === ($etags[$hash->fileId] ?? null))
			: array_filter($this->visualHashes->find($planned), static fn (VisualHash $hash): bool => $hash->etag === ($etags[$hash->fileId] ?? null) && $hash->method === DifferenceHash::METHOD);
		$failed = array_flip($this->failed($phase, $planned, $etags));
		return array_values(array_filter($planned, static fn (int $fileId): bool => !isset($current[$fileId]) && !isset($failed[$fileId])));
	}

	/**
	 * The planned file ids whose hash of the phase failed at their current etag, in file id order.
	 * @param list<int> $planned
	 * @param array<int, string> $etags
	 * @return list<int>
	 */
	private function failed(HashPhase $phase, array $planned, array $etags): array {
		if ($planned === []) {
			return [];
		}
		$failed = array_keys(array_filter($this->failures->find($phase->kind(), $planned), static fn (string $etag, int $fileId): bool => $etag === ($etags[$fileId] ?? null), ARRAY_FILTER_USE_BOTH));
		sort($failed);
		return $failed;
	}

	/**
	 * The paths below the user's files of `$fileIds`, in their order.
	 * @param list<LibraryFolder> $folders
	 * @param list<array{fileId: int, parent: int, name: string, size: int, etag: string}> $files
	 * @param list<int> $fileIds
	 * @return list<string>
	 */
	private static function paths(string $root, array $folders, array $files, array $fileIds): array {
		$base = rtrim('/' . trim($root, '/'), '/');
		$folderPaths = array_column(array_map(static fn (LibraryFolder $folder): array => ['id' => $folder->fileId, 'path' => $folder->path], $folders), 'path', 'id');
		$byId = array_column($files, null, 'fileId');
		return array_map(static fn (int $fileId): string => $base . ($folderPaths[$byId[$fileId]['parent']] ?? '') . '/' . $byId[$fileId]['name'], $fileIds);
	}

	/** @throws \OCP\DB\Exception */
	private function hash(IUser $user, HashPhase $phase, int $fileId, string $etag): void {
		try {
			if ($phase === HashPhase::Content) {
				$this->contentHashes->replace([$this->source->content($user, $fileId)]);
			} else {
				$this->visualHashes->replace([$this->source->visual($user, $fileId)]);
			}
		} catch (HashFailedException $e) {
			$this->logger->warning('Could not hash a library file', ['fileId' => $fileId, 'phase' => $phase->value, 'exception' => $e]);
			$this->failures->record($phase->kind(), $fileId, $etag);
		}
	}
}
