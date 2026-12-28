<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Copy;

use OCA\Honeycomb\BackgroundJob\CopyPhotos;
use OCA\Honeycomb\Service\Copy\ConflictCheck;
use OCA\Honeycomb\Service\Copy\CopiedDecisions;
use OCA\Honeycomb\Service\Copy\CopyJobService;
use OCA\Honeycomb\Service\Copy\CopyPlanner;
use OCA\Honeycomb\Service\Copy\CopyRunner;
use OCA\Honeycomb\Service\Copy\CopyUndo;
use OCA\Honeycomb\Service\Copy\LibraryScope;
use OCA\Honeycomb\Service\Copy\PhotoCopier;
use OCA\Honeycomb\Service\Files\UserFolderResolver;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCA\Honeycomb\Service\Settings\SettingsService;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Tests\Service\FakeActor;
use OCA\Honeycomb\Tests\Service\FakeClock;
use OCA\Honeycomb\Tests\Service\FakeCopyJobStore;
use OCA\Honeycomb\Tests\Service\FakeFlagStore;
use OCA\Honeycomb\Tests\Service\FakeTree;
use OCA\Honeycomb\Tests\Service\ProtectsOriginals;
use OCA\Honeycomb\Tests\Service\SpacesTrashNames;
use OCP\App\IAppManager;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJobList;
use OCP\Config\IUserConfig;
use OCP\Files\ISetupManager;
use OCP\IUser;
use OCP\IUserManager;
use Psr\Log\NullLogger;

/** The copy services over alice's in-memory files, a job list that only queues, and the job runner run by hand. */
trait CopyFixture {
	use FakeActor;
	use ProtectsOriginals;
	use FakeTree;
	use SpacesTrashNames;

	private ?FakeCopyJobStore $copyStore = null;
	private ?FakeFlagStore $copyFlags = null;
	/** The second the clock shows. */
	private int $now = 1_000;
	/** @var list<array{string, mixed}> the jobs queued in the job list, in order */
	private array $queue = [];
	private bool $trashBinOn = true;
	/** Whether alice's account is deleted before the job runner runs. */
	private bool $aliceGone = false;
	/** What the job runner tears down before a copy job; a stub where a test watches none. */
	private ?ISetupManager $fileSystem = null;
	/** @var list<string> alice's library roots; none means her whole home */
	private array $libraryRoots = [];

	private function store(): FakeCopyJobStore {
		return $this->copyStore ??= new FakeCopyJobStore();
	}

	private function flags(): FakeFlagStore {
		return $this->copyFlags ??= new FakeFlagStore();
	}

	private function clock(): ITimeFactory {
		$clock = $this->createStub(ITimeFactory::class);
		$clock->method('getTime')->willReturnCallback(fn (): int => $this->now);
		return $clock;
	}

	private function photos(): UserPhotos {
		return new UserPhotos(new UserFolderResolver($this->treeRoot()));
	}

	private function jobList(): IJobList {
		$jobs = $this->createStub(IJobList::class);
		$jobs->method('add')->willReturnCallback(function (string $class, mixed $argument = null): void {
			if (!in_array([$class, $argument], $this->queue, true)) {
				$this->queue[] = [$class, $argument];
			}
		});
		$jobs->method('remove')->willReturnCallback(function (string $class, mixed $argument = null): void {
			$this->queue = array_values(array_filter($this->queue, static fn (array $entry): bool => $entry !== [$class, $argument]));
		});
		return $jobs;
	}

	private function library(): LibraryScope {
		$config = $this->createStub(IUserConfig::class);
		$config->method('getValueString')->willReturnCallback(
			fn (string $userId, string $app, string $key, string $default = ''): string => $key === 'library_roots' && $this->libraryRoots !== [] ? json_encode($this->libraryRoots, JSON_THROW_ON_ERROR) : $default,
		);
		return new LibraryScope(new SettingsService($config));
	}

	private function planner(): CopyPlanner {
		return new CopyPlanner($this->photos(), $this->library());
	}

	private function service(): CopyJobService {
		$apps = $this->createStub(IAppManager::class);
		$apps->method('isEnabledForUser')->willReturnCallback(fn (string $app): bool => $app === 'files_trashbin' && $this->trashBinOn);
		return new CopyJobService($this->photos(), $this->planner(), $this->store(), $this->jobList(), $this->clock(), $this->originalsGuard(), $apps, $this->copier(new LockWait(new FakeClock())));
	}

	private function copier(LockWait $lockWait): PhotoCopier {
		return new PhotoCopier($this->photos(), $this->store(), new ConflictCheck($this->treeTrashBin(), $this->originalsGuard(), $this->store()), new CopiedDecisions($this->flags()), $lockWait, $this->trashSpacing(), $this->nameLock(), $this->fileAudit(), $this->clock(), new NullLogger());
	}

	private function runner(): CopyRunner {
		$users = $this->createStub(IUserManager::class);
		$users->method('get')->willReturnCallback(fn (string $userId): ?IUser => match (true) {
			$userId === 'alice' && !$this->aliceGone => $this->treeUser(),
			$userId === 'bob' => $this->bob(),
			default => null,
		});
		$lockWait = new LockWait(new FakeClock());
		$undo = new CopyUndo($this->store(), $this->treeTrashBin(), $lockWait, $this->trashSpacing(), $this->fileAudit(), new NullLogger());
		return new CopyRunner($this->store(), $users, $this->photos(), $this->copier($lockWait), $undo, $this->library(), $this->clock(), $this->actingUser());
	}

	private function bob(): IUser {
		$bob = $this->createStub(IUser::class);
		$bob->method('getUID')->willReturn('bob');
		return $bob;
	}

	/** Runs the queued jobs as core's job runner does: each is taken off the list, then run; until none is left. */
	private function runQueued(int $rounds = 10): void {
		for ($round = 0; $round < $rounds && $this->queue !== []; $round++) {
			$entry = array_shift($this->queue);
			self::assertSame(CopyPhotos::class, $entry[0]);
			/** @var mixed $argument */
			$argument = $entry[1];
			$job = new CopyPhotos($this->clock(), $this->runner(), $this->jobList(), $this->fileSystem ?? $this->createStub(ISetupManager::class), new NullLogger());
			(new \ReflectionMethod($job, 'run'))->invoke($job, $argument);
		}
	}

	/**
	 * Starts a copy of the pictures to the target with alice's request.
	 * @param list<array<string, mixed>> $pictures
	 * @return array<string, mixed>
	 */
	private function start(array $pictures, string $target = '/Out', string $what = 'whole', string $conflict = 'suffix', bool $writeDecisions = false, bool $permanent = false): array {
		return $this->service()->start($this->treeUser(), $target, $what, $conflict, $writeDecisions, $permanent, $pictures);
	}

	/**
	 * A picture of these files, each `[id, kind]`, with the ETags of the tree.
	 * @param list<array{int, string}> $files
	 * @return array{files: list<array{fileId: int, etag: string, kind: string}>, xmp?: string}
	 */
	private static function picture(array $files, ?string $xmp = null): array {
		$picture = ['files' => array_map(static fn (array $file): array => ['fileId' => $file[0], 'etag' => "etag-{$file[0]}", 'kind' => $file[1]], $files)];
		if ($xmp !== null) {
			$picture['xmp'] = $xmp;
		}
		return $picture;
	}

	/** A RAW, its JPEG and the RAW's sidecar in `/In`, a single JPEG, and the target `/Out`. */
	private function pair(): void {
		$this->addFiles([1 => '/In/A.RAF', 2 => '/In/A.JPG', 3 => '/In/A.RAF.xmp', 4 => '/In/B.JPG']);
		$this->addFolder('/Out');
	}

	/** @return array{files: list<array{fileId: int, etag: string, kind: string}>, xmp?: string} */
	private static function pairPicture(?string $xmp = null): array {
		return self::picture([[1, 'raw'], [2, 'rendered'], [3, 'sidecar']], $xmp);
	}

	/** An XMP packet the sidecar check lets pass. */
	private static function packet(string $label): string {
		return '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmp:Label="' . $label . '"/></rdf:RDF></x:xmpmeta><?xpacket end="w"?>';
	}

	/** @return array<string, int> path below alice's files → file id, of the files in the folder */
	private function filesIn(string $folder): array {
		$found = array_filter($this->files, static fn (string $path): bool => dirname($path) === $folder);
		asort($found);
		return array_flip($found);
	}
}
