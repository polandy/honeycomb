<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Honeycomb\Domain\Store\UserJobs;
use OCP\Files\IAppData;
use OCP\Files\IRootFolder;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\Files\SimpleFS\ISimpleFile;
use OCP\Files\SimpleFS\ISimpleFolder;
use OCP\Files\Storage\IStorage;

/** Keeps each user's server job as one JSON file in a folder of the app's data, named by a hash of the user id (ADR 0099). */
abstract class AppDataUserJobs implements UserJobs {
	private const string USER_KEY = 'userId';
	/** The app's own folder in the app data, named by the app id. */
	private const string APP_FOLDER = 'honeycomb';
	private const string UNREADABLE = 'The stored jobs cannot be read';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through the service alias, with the app's own data. */
	public function __construct(
		private IAppData $appData,
		private IRootFolder $root,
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
			$this->refuseUnreadable('/' . self::name($userId));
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
			$this->refuseUnreadable('/' . self::name($userId));
		}
	}

	#[\Override]
	public function users(): array {
		try {
			$files = $this->storedFolder()->getDirectoryListing();
		} catch (NotFoundException) {
			$this->refuseUnreadable();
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
	 * The folder of the jobs for a read, which must neither create it (two first reads at once then fail on SQLite) nor ask the app data for a missing one, which remembers "not there" for the life of the process.
	 * @throws NotFoundException when no job was ever saved, or the folder cannot be read
	 */
	private function storedFolder(): ISimpleFolder {
		$this->root->get($this->folderPath());
		return $this->appData->getFolder($this->folderName());
	}

	private function folderPath(): string {
		return '/' . $this->root->getAppDataDirectoryName() . '/' . self::APP_FOLDER . '/' . $this->folderName();
	}

	/**
	 * Tells "not there" from "cannot be read" after a read of `$file` in the folder of the jobs found nothing: core answers both the same.
	 * @throws NotPermittedException when a folder on the way cannot be listed or entered
	 */
	private function refuseUnreadable(string $file = ''): void {
		$mount = $this->root->getMount($this->folderPath());
		$storage = $mount->getStorage() ?? throw new NotPermittedException(self::UNREADABLE);
		$path = '';
		// The storage's root: an unreadable data directory is refused like any folder below it.
		$parent = '';
		foreach (explode('/', ltrim($this->folderPath() . $file, '/')) as $name) {
			$path .= '/' . $name;
			$inside = $mount->getInternalPath($path);
			if (!$storage->file_exists($inside)) {
				// The second look keeps out a file another request creates just now.
				if (self::lists($storage, $parent, $name) && !$storage->file_exists($inside)) {
					throw new NotPermittedException(self::UNREADABLE);
				}
				return;
			}
			if (!$storage->isReadable($inside)) {
				throw new NotPermittedException(self::UNREADABLE);
			}
			$parent = $inside;
		}
	}

	private static function lists(IStorage $storage, string $folder, string $name): bool {
		$handle = $storage->opendir($folder);
		if ($handle === false) {
			throw new NotPermittedException(self::UNREADABLE);
		}
		do {
			$entry = readdir($handle);
		} while ($entry !== false && $entry !== $name);
		closedir($handle);
		return $entry === $name;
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
