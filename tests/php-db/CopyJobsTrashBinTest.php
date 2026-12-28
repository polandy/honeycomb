<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\DbTests;

use OCA\Honeycomb\BackgroundJob\CopyPhotos;
use OCA\Honeycomb\Service\Copy\CopyJobService;
use OCP\BackgroundJob\IJobList;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\Files\ISetupManager;
use OCP\IUser;
use OCP\IUserManager;
use OCP\Server;

/** Copy jobs of two users run one after the other in one process against the real `files_trashbin` (MOVE-006.44). */
final class CopyJobsTrashBinTest extends DbTestCase {
	private const string PASSWORD = 'honeycomb-copy-Passw0rd-long!';

	private static int $usersMade = 0;
	/** @var list<IUser> */
	private array $users = [];

	#[\Override]
	protected function setUp(): void {
		parent::setUp();
		$this->freshFileSystem();
		foreach (['first', 'second'] as $name) {
			// A user per test: Nextcloud keeps the mounts of a deleted user for the rest of the process.
			$uid = "hc-copy-$name-" . ++self::$usersMade;
			Server::get(IUserManager::class)->get($uid)?->delete();
			$user = Server::get(IUserManager::class)->createUser($uid, self::PASSWORD);
			assert($user instanceof IUser);
			$this->users[] = $user;
		}
	}

	#[\Override]
	protected function tearDown(): void {
		foreach ($this->users as $user) {
			Server::get(IJobList::class)->remove(CopyPhotos::class);
			$user->delete();
		}
		$this->freshFileSystem();
		parent::tearDown();
	}

	// spec: MOVE-006.44
	public function testEachUsersReplacedFileLandsInTheirOwnTrashBin(): void {
		$jobs = [];
		foreach ($this->users as $user) {
			$this->freshFileSystem();
			$jobs[] = $this->startCopy($user, 'replace', 'old');
		}

		$this->runJobs($jobs);

		foreach ($this->users as $user) {
			$this->assertSame(['new'], $this->contents($user, 'files/Out'), $user->getUID());
			$this->assertSame(['old'], $this->contents($user, 'files_trashbin/files'), $user->getUID());
		}
	}

	// spec: MOVE-006.44
	public function testEachUsersUndoneCopyLandsInTheirOwnTrashBin(): void {
		$jobs = [];
		foreach ($this->users as $user) {
			$this->freshFileSystem();
			$jobs[] = $this->startCopy($user, 'suffix');
		}
		$this->runJobs($jobs);
		foreach ($this->users as $index => $user) {
			$this->freshFileSystem();
			Server::get(CopyJobService::class)->undo($user, $jobs[$index]);
		}

		$this->runJobs($jobs);

		foreach ($this->users as $user) {
			$this->assertSame([], $this->contents($user, 'files/Out'), $user->getUID());
			$this->assertSame(['new'], $this->contents($user, 'files_trashbin/files'), $user->getUID());
		}
	}

	/** Forgets the file system set up so far, as between two requests. */
	private function freshFileSystem(): void {
		Server::get(ISetupManager::class)->tearDown();
	}

	/** Starts a copy of `In/A.JPG` into `Out`, which holds an `A.JPG` of `$taken` when given; the job's id. */
	private function startCopy(IUser $user, string $conflict, ?string $taken = null): int {
		$home = Server::get(IRootFolder::class)->getUserFolder($user->getUID());
		$source = $home->newFolder('In')->newFile('A.JPG', 'new');
		$out = $home->newFolder('Out');
		if ($taken !== null) {
			$out->newFile('A.JPG', $taken);
		}
		$picture = ['files' => [['fileId' => $source->getId(), 'etag' => $source->getEtag(), 'kind' => 'rendered']]];
		return Server::get(CopyJobService::class)->start($user, '/Out', 'whole', $conflict, false, false, [$picture])['id'];
	}

	/**
	 * Runs the queued jobs one after the other, as one cron process does.
	 * @param list<int> $ids
	 */
	private function runJobs(array $ids): void {
		$this->freshFileSystem();
		foreach ($ids as $id) {
			$job = Server::get(CopyPhotos::class);
			$job->setArgument(CopyPhotos::argument($id));
			$job->start(Server::get(IJobList::class));
		}
	}

	/** @return list<string> what the files directly in this folder of the user's home hold */
	private function contents(IUser $user, string $path): array {
		$this->freshFileSystem();
		$home = Server::get(IRootFolder::class)->getUserFolder($user->getUID())->getParent();
		if (!$home->nodeExists($path)) {
			return [];
		}
		$folder = $home->get($path);
		assert($folder instanceof Folder);
		return array_values(array_map(static function (mixed $file): string {
			assert($file instanceof File);
			return (string)$file->getContent();
		}, $folder->getDirectoryListing()));
	}
}
