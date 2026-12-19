<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Honeycomb\Domain\CleanupEntry;
use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\Store\CleanupLogStore;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\Folder;
use OCP\IUser;
use OCP\Security\ISecureRandom;

/** The duplicates trash with its run log: every file the trash bin got is written under the run's key (DUPLICATES-006.17, ADR 0122). */
final readonly class CleanupTrash {
	/** The run key's length and characters. */
	public const int RUN_LENGTH = 16;
	public const string RUN_PATTERN = '/^[A-Za-z0-9]{16}$/';
	/** How long the log keeps an entry: Nextcloud's default trash retention. */
	public const int RETENTION_SECONDS = 30 * 86_400;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private DuplicateTrash $trash,
		private UserPhotos $photos,
		private CleanupLogStore $log,
		private ISecureRandom $random,
		private ITimeFactory $time,
	) {
	}

	/**
	 * Trashes the groups as `DuplicateTrash` does and logs what went under `$run`, or a new key when it is empty.
	 * @param array<array-key, mixed> $groups
	 * @return array{groups: list<list<list<array{fileId: int, result: TrashResult}>>>, run: ?string}
	 * @throws InvalidRequestException for a malformed run key, and as `DuplicateTrash::trash`
	 * @throws \OCA\Honeycomb\Service\Safety\OriginalsProtectedException
	 * @throws \OCA\Honeycomb\Service\Trash\TrashBinDisabledException
	 * @throws \OCP\DB\Exception
	 */
	public function trash(IUser $user, array $groups, string $run): array {
		if ($run !== '' && preg_match(self::RUN_PATTERN, $run) !== 1) {
			throw InvalidRequestException::because(Reason::BadValue, 'run must be a key of ' . self::RUN_LENGTH . ' letters or digits');
		}
		$files = $this->filesOf($this->photos->userFolder($user), $groups);
		$answer = $this->trash->trash($user, $groups);
		$trashed = [];
		foreach ($answer as $group) {
			foreach ($group as $copy) {
				foreach ($copy as $file) {
					if ($file['result'] === TrashResult::Trashed && isset($files[$file['fileId']])) {
						$trashed[] = $files[$file['fileId']];
					}
				}
			}
		}
		if ($trashed === []) {
			return ['groups' => $answer, 'run' => $run === '' ? null : $run];
		}
		$run = $run === '' ? $this->random->generate(self::RUN_LENGTH, ISecureRandom::CHAR_ALPHANUMERIC) : $run;
		$now = $this->time->getTime();
		$this->log->forgetBefore($user->getUID(), $now - self::RETENTION_SECONDS);
		$this->log->record($user->getUID(), array_map(static fn (array $file): CleanupEntry => new CleanupEntry($run, $file[0], $file[1], $file[2], $file[3], $file[4], $now), $trashed));
		return ['groups' => $answer, 'run' => $run];
	}

	/**
	 * Each removed file of the request with its copy's lead, the lead's folder and its size, read before the trash moves them.
	 * @param array<array-key, mixed> $groups
	 * @return array<int, array{int, int, int, string, int}> lead, file, folder id, folder path, bytes by file id
	 */
	private function filesOf(Folder $userFolder, array $groups): array {
		$files = [];
		/** @var mixed $group */
		foreach ($groups as $group) {
			/** @var mixed $copies */
			$copies = is_array($group) ? $group['copies'] ?? null : null;
			/** @var mixed $copy */
			foreach (is_array($copies) ? $copies : [] as $copy) {
				$ids = is_array($copy) ? array_values(array_filter(array_map(static fn (mixed $file): mixed => is_array($file) ? $file['fileId'] ?? null : null, $copy), is_int(...))) : [];
				$lead = $ids === [] ? null : $userFolder->getFirstNodeById($ids[0]);
				$parent = $lead?->getParent();
				$path = $parent === null ? null : $userFolder->getRelativePath($parent->getPath());
				if ($parent === null || $path === null) {
					continue;
				}
				foreach ($ids as $fileId) {
					$size = $userFolder->getFirstNodeById($fileId)?->getSize() ?? 0;
					$files[$fileId] = [$ids[0], $fileId, $parent->getId(), ltrim($path, '/'), (int)$size];
				}
			}
		}
		return $files;
	}
}
