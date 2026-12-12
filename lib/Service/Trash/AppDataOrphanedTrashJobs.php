<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

use OCA\Honeycomb\AppInfo\Application;
use OCA\Honeycomb\Domain\Store\OrphanedTrashJobs;
use OCP\Files\AppData\IAppDataFactory;
use OCP\Files\IAppData;
use OCP\Files\NotFoundException;
use OCP\Files\SimpleFS\ISimpleFile;
use OCP\Files\SimpleFS\ISimpleFolder;

/** Keeps each user's orphaned-sidecar trash job as one JSON file in the app's data, named by a hash of the user id (ADR 0097). */
final class AppDataOrphanedTrashJobs implements OrphanedTrashJobs {
	private const string FOLDER = 'orphaned-trash-jobs';
	private const string USER_KEY = 'userId';

	private IAppData $appData;

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through the service alias. */
	public function __construct(IAppDataFactory $appData) {
		$this->appData = $appData->get(Application::APP_ID);
	}

	#[\Override]
	public function load(string $userId): ?array {
		try {
			$stored = json_decode($this->folder()->getFile(self::name($userId))->getContent(), true, flags: JSON_THROW_ON_ERROR);
		} catch (NotFoundException) {
			return null;
		} catch (\JsonException) {
			return [];
		}
		return is_array($stored) ? $stored : [];
	}

	#[\Override]
	public function save(string $userId, array $job): void {
		$folder = $this->folder();
		$name = self::name($userId);
		$content = json_encode([self::USER_KEY => $userId] + $job, JSON_THROW_ON_ERROR);
		$folder->fileExists($name) ? $folder->getFile($name)->putContent($content) : $folder->newFile($name, $content);
	}

	#[\Override]
	public function delete(string $userId): void {
		try {
			$this->folder()->getFile(self::name($userId))->delete();
		} catch (NotFoundException) {
			// Nothing stored: nothing to forget.
		}
	}

	#[\Override]
	public function users(): array {
		$users = [];
		foreach ($this->folder()->getDirectoryListing() as $file) {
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
			$stored = json_decode($file->getContent(), true, flags: JSON_THROW_ON_ERROR);
		} catch (\JsonException|NotFoundException) {
			return null;
		}
		$userId = is_array($stored) ? $stored[self::USER_KEY] ?? null : null;
		return is_string($userId) ? $userId : null;
	}

	private function folder(): ISimpleFolder {
		try {
			return $this->appData->getFolder(self::FOLDER);
		} catch (NotFoundException) {
			return $this->appData->newFolder(self::FOLDER);
		}
	}

	private static function name(string $userId): string {
		return hash('sha256', $userId) . '.json';
	}
}
