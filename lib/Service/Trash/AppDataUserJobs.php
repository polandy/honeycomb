<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Honeycomb\Domain\Store\UserJobs;
use OCP\Files\IAppData;
use OCP\Files\NotFoundException;
use OCP\Files\SimpleFS\ISimpleFile;
use OCP\Files\SimpleFS\ISimpleFolder;

/** Keeps each user's server job as one JSON file in a folder of the app's data, named by a hash of the user id (ADR 0099). */
abstract class AppDataUserJobs implements UserJobs {
	private const string USER_KEY = 'userId';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through the service alias, with the app's own data. */
	public function __construct(
		private IAppData $appData,
	) {
	}

	/** The app-data folder that holds the jobs of this kind. */
	abstract protected function folderName(): string;

	#[\Override]
	public function load(string $userId): ?array {
		try {
			/** @var mixed $stored */
			$stored = json_decode($this->storedFolder()->getFile(self::name($userId))->getContent(), true, flags: JSON_THROW_ON_ERROR);
		} catch (NotFoundException) {
			return null;
		} catch (\JsonException) {
			return [];
		}
		return is_array($stored) ? $stored : [];
	}

	#[\Override]
	public function save(string $userId, array $job): void {
		$folder = $this->folderToSaveIn();
		$name = self::name($userId);
		$content = json_encode([self::USER_KEY => $userId] + $job, JSON_THROW_ON_ERROR);
		$folder->fileExists($name) ? $folder->getFile($name)->putContent($content) : $folder->newFile($name, $content);
	}

	#[\Override]
	public function delete(string $userId): void {
		try {
			$this->storedFolder()->getFile(self::name($userId))->delete();
		} catch (NotFoundException) {
			// Nothing stored: nothing to forget.
		}
	}

	#[\Override]
	public function users(): array {
		try {
			$files = $this->storedFolder()->getDirectoryListing();
		} catch (NotFoundException) {
			return [];
		}
		$users = [];
		foreach ($files as $file) {
			$userId = self::userOf($file);
			if ($userId !== null) {
				$users[] = $userId;
			}
		}
		return $users;
	}

	/** The user id stored in a job file, null for one that cannot be read. */
	private static function userOf(ISimpleFile $file): ?string {
		try {
			/** @var mixed $stored */
			$stored = json_decode($file->getContent(), true, flags: JSON_THROW_ON_ERROR);
		} catch (\JsonException|NotFoundException) {
			return null;
		}
		/** @var mixed $userId */
		$userId = is_array($stored) ? $stored[self::USER_KEY] ?? null : null;
		return is_string($userId) ? $userId : null;
	}

	/**
	 * The folder of the jobs for a read, which must not create it: that writes to the file cache, and two first reads at once then fail on SQLite.
	 * @throws NotFoundException when no job was ever saved
	 */
	private function storedFolder(): ISimpleFolder {
		return $this->appData->getFolder($this->folderName());
	}

	/** The folder of the jobs, created by the first save. */
	private function folderToSaveIn(): ISimpleFolder {
		try {
			return $this->storedFolder();
		} catch (NotFoundException) {
			return $this->appData->newFolder($this->folderName());
		}
	}

	private static function name(string $userId): string {
		return hash('sha256', $userId) . '.json';
	}
}
