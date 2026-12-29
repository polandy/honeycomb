<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Honeycomb\Domain\DuplicateCopy;
use OCA\Honeycomb\Domain\KeptReason;
use OCA\Honeycomb\Domain\Store\KeptCopies;
use OCA\Honeycomb\Domain\Store\VersionHistories;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCP\App\IAppManager;
use OCP\Files\File;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/** Checks for the listing what `TrashService` checks again at the removal: whether a copy is a digiKam version, the user may delete all its files and the trash bin would keep them (DUPLICATES-006.27, ADR 0135). */
final class CopyRemovalCheck implements KeptCopies {
	private const string TRASH_BIN_APP = 'files_trashbin';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private UserPhotos $photos,
		private IAppManager $apps,
		private TrashBinGuard $trashBinGuard,
		private VersionHistories $histories,
		private LoggerInterface $logger,
	) {
	}

	#[\Override]
	public function of(IUser $user, array $copies): array {
		$leads = array_map(static fn (DuplicateCopy $copy): int => $copy->lead, $copies);
		if (!$this->apps->isEnabledForUser(self::TRASH_BIN_APP, $user)) {
			return array_fill_keys($leads, KeptReason::NoTrashBin);
		}
		$files = $this->photos->listedFiles($user, array_merge(...array_map(static fn (DuplicateCopy $copy): array => array_column($copy->files, 'fileId'), $copies)));
		/** @var array<string, ?float> $rooms */
		$rooms = [];
		$roomOf = function (File $file) use ($user, &$rooms): ?float {
			$folder = dirname($file->getPath());
			if (!array_key_exists($folder, $rooms)) {
				$rooms[$folder] = $this->trashBinGuard->room($user->getUID(), $file);
			}
			return $rooms[$folder];
		};
		$kept = [];
		foreach ($copies as $copy) {
			$reason = $this->reasonOf($copy, $files, $roomOf);
			if ($reason !== null) {
				$kept[$copy->lead] = $reason;
			}
		}
		return $kept;
	}

	/**
	 * @param array<int, File> $files the files the user reaches, by id
	 * @param \Closure(File): ?float $roomOf
	 */
	private function reasonOf(DuplicateCopy $copy, array $files, \Closure $roomOf): ?KeptReason {
		$version = $this->versionOf(array_intersect_key($files, array_column($copy->files, 'fileId', 'fileId')));
		if ($version !== null) {
			return $version;
		}
		foreach ($copy->files as ['fileId' => $fileId]) {
			$file = $files[$fileId] ?? null;
			$reason = $file === null ? KeptReason::NotPermitted : $this->refusal($file, $roomOf);
			if ($reason !== null) {
				return $reason;
			}
		}
		return null;
	}

	/**
	 * Whether one of a copy's files is a digiKam version, named before one that cannot be read.
	 * @param array<int, File> $files
	 */
	private function versionOf(array $files): ?KeptReason {
		$reasons = array_map($this->histories->listed(...), $files);
		return in_array(KeptReason::Version, $reasons, true) ? KeptReason::Version : (in_array(KeptReason::Unreadable, $reasons, true) ? KeptReason::Unreadable : null);
	}

	/** @param \Closure(File): ?float $roomOf */
	private function refusal(File $file, \Closure $roomOf): ?KeptReason {
		try {
			if (!$file->isDeletable()) {
				return KeptReason::NotPermitted;
			}
			return match ($this->trashBinGuard->refusalWithin($file, static fn (): ?float => $roomOf($file))) {
				null => null,
				TrashResult::TooLarge => KeptReason::TooLarge,
				default => KeptReason::NoTrashBin,
			};
		} catch (\Throwable $e) {
			// Not known to be kept by the trash bin, so the copy stays.
			$this->logger->warning('Could not check whether the trash bin would keep a copy', ['exception' => $e]);
			return KeptReason::NoTrashBin;
		}
	}
}
