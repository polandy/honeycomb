<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Trash;

use OCA\Honeycomb\Domain\FileFlag;
use OCA\Honeycomb\Domain\Flag;
use OCA\Honeycomb\Service\Support\LockWait;
use OCA\Honeycomb\Service\Support\UserJobLock;
use OCA\Honeycomb\Service\Trash\RejectsTrashJob;
use OCA\Honeycomb\Tests\Service\FakeLocks;
use OCA\Honeycomb\Tests\Service\FakeTransactions;
use OCA\Honeycomb\Tests\Service\TrashServiceFixtures;
use OCP\App\IAppManager;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\Node;
use OCP\Security\ISecureRandom;
use Psr\Log\LoggerInterface;

/** Builds the delete-rejected run over alice's fake files: rejected JPEGs, a run store and locks shared by every worker, as two processes share them. */
trait RejectsRunFixture {
	use TrashServiceFixtures;

	private FakeRejectsTrashRuns $runs;
	private FakeLocks $runLocks;
	/** @var array<int, Node> */
	private array $nodes = [];
	private bool $trashBinOn = true;
	private int $tokens = 0;

	private function setUpRun(): void {
		$this->runs = new FakeRejectsTrashRuns();
		$this->runLocks = new FakeLocks();
	}

	/** Rejected JPEGs with these file ids, a byte each. */
	private function rejectedFiles(int ...$fileIds): void {
		foreach ($fileIds as $fileId) {
			$this->nodes[$fileId] = $this->file($fileId, "IMG_$fileId.JPG");
			$this->flags()->rows[$fileId] = new FileFlag($fileId, Flag::Rejected, false, 100);
		}
	}

	private function runTime(): ITimeFactory {
		$time = $this->createStub(ITimeFactory::class);
		$time->method('getTime')->willReturnCallback(fn (): int => $this->clock()->now);
		return $time;
	}

	/** A run service as one request or cron run gets it. */
	private function job(?LoggerInterface $logger = null): RejectsTrashJob {
		$apps = $this->createStub(IAppManager::class);
		$apps->method('isEnabledForUser')->willReturnCallback(fn (string $app): bool => $app === 'files_trashbin' && $this->trashBinOn);
		$random = $this->createStub(ISecureRandom::class);
		$random->method('generate')->willReturnCallback(fn (): string => 'token-' . ++$this->tokens);
		$logger ??= $this->createStub(LoggerInterface::class);
		return new RejectsTrashJob($this->runs, $this->service($this->nodes, logger: $logger), new UserJobLock($this->runLocks, new LockWait($this->clock()), new FakeTransactions(), $logger), $this->runTime(), $random, $apps, $this->originalsGuard(), $this->userPhotos($this->nodes), $this->flags(), $logger);
	}

	/**
	 * The start form of single-file pictures in folder `P`, each with its listed ETag.
	 * @return list<array{id: int, folder: string, files: list<array{fileId: int, etag: string}>, bytes: int}>
	 */
	private static function pictures(int ...$fileIds): array {
		return array_values(array_map(static fn (int $id): array => ['id' => $id, 'folder' => 'P', 'files' => [['fileId' => $id, 'etag' => "etag-$id"]], 'bytes' => 1], $fileIds));
	}

	/** @return array{id: int, folder: string, files: list<array{fileId: int, etag: string}>, bytes: int, flag: string} */
	private static function chosen(int $fileId, string $flag): array {
		return self::pictures($fileId)[0] + ['flag' => $flag];
	}

	private function setRow(int $fileId, ?Flag $flag): void {
		unset($this->flags()->rows[$fileId]);
		if ($flag !== null) {
			$this->flags()->rows[$fileId] = new FileFlag($fileId, $flag, false, 100);
		}
	}
}
