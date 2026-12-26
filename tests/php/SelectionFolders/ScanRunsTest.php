<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\WorkerLease;
use OCA\Honeycomb\SelectionFolders\RunState;
use OCA\Honeycomb\SelectionFolders\ScanNotFoundException;
use OCA\Honeycomb\SelectionFolders\ScanRuns;
use OCA\Honeycomb\SelectionFolders\ScanStartingException;
use OCA\Honeycomb\SelectionFolders\ServerRun;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

/** The scan as a server run: its workers, its lease, Pause, Resume, Stop and its ends (SELFOLDERS-002, ADR 0129). */
final class ScanRunsTest extends TestCase {
	use ScanRunsFixture;

	#[\Override]
	protected function setUp(): void {
		$this->setUpRuns();
	}

	/** Starts a scan and answers its id. */
	private function started(): string {
		return $this->scans()->start($this->user(), [100])['scanId'];
	}

	/**
	 * Works on the run as the cron job does and answers it.
	 * @return array{state: string, pass: string, stopped: bool, done: bool, scannedAt: ?int, ...}
	 */
	private function worked(?LoggerInterface $logger = null): array {
		$status = $this->scans($logger)->step($this->user(), 240);
		$this->assertNotNull($status);
		return $status;
	}

	/** @param list<int> $expected the ids read, in any order, each once */
	private function assertReadOnce(array $expected): void {
		$reads = $this->reader->reads;
		sort($reads);
		$this->assertSame($expected, $reads);
	}

	// spec: SELFOLDERS-002.36
	public function testAPageAndTheCronJobAtOnceDoEachChunkOnce(): void {
		$scanId = $this->started();
		$duringTheChunk = [];
		$this->reader->onRead = function () use (&$duringTheChunk): void {
			$this->reader->onRead = null;
			$duringTheChunk[] = $this->worked()['state'];
			$duringTheChunk[] = count($this->reader->reads);
		};

		$status = $this->scans()->run($this->user(), $scanId);

		$this->assertSame(['running', 1], $duringTheChunk, 'the second worker reads nothing while the first holds the run');
		$this->assertSame(['done' => 2, 'total' => 5], $status['passes']['copies']);
		$this->assertSame('done', $this->worked()['state']);
		$this->assertReadOnce([1, 2, 3, 4, 5, 10]);
	}

	// spec: SELFOLDERS-002.37
	public function testALapsedLeaseIsTakenOverAndAnOpenOneIsNot(): void {
		$scanId = $this->started();
		$this->runStore->save('anna', new ServerRun(ScanRuns::KIND, $scanId, RunState::Running, lease: WorkerLease::from('dead', $this->clock->now)));

		$this->clock->now += WorkerLease::SECONDS - 1;
		$this->assertSame('running', $this->worked()['state']);
		$this->assertSame([], $this->reader->reads);

		$this->clock->now++;
		$this->assertSame('done', $this->worked()['state']);
		$this->assertReadOnce([1, 2, 3, 4, 5, 10]);
	}

	// spec: SELFOLDERS-002.37
	public function testAWorkerThatLostItsLeaseDoesNotReopenTheFinishedScan(): void {
		$scanId = $this->started();
		$this->reader->onRead = function (): void {
			$this->reader->onRead = null;
			$this->clock->now += WorkerLease::SECONDS;
			$this->assertSame('done', $this->worked()['state']);
		};

		$status = $this->scans()->run($this->user(), $scanId);

		$this->assertSame(['done', 'done', true], [$status['state'], $status['pass'], $status['done']]);
		$this->assertNotNull($status['scannedAt']);
	}

	// spec: SELFOLDERS-002.15
	public function testPauseHoldsAfterTheChunkInFlightAndResumeGoesOnFromThere(): void {
		$scanId = $this->started();
		$answered = null;
		$this->reader->onRead = function () use ($scanId, &$answered): void {
			$this->reader->onRead = null;
			$answered = $this->scans()->pause($this->user(), $scanId)['state'];
		};

		$status = $this->worked();

		$this->assertSame('pausing', $answered);
		$this->assertSame('paused', $status['state']);
		$this->assertFalse($status['done']);
		$this->assertSame([1, 2], $this->reader->reads);
		$this->assertSame('paused', $this->worked()['state']);
		$this->assertSame([], $this->scans()->users());
		$this->assertSame([1, 2], $this->reader->reads);

		$this->assertSame('running', $this->scans()->resume($this->user(), $scanId)['state']);
		$this->assertSame('done', $this->worked()['state']);
		$this->assertReadOnce([1, 2, 3, 4, 5, 10]);
	}

	// spec: SELFOLDERS-002.15
	public function testStopHoldsAfterTheChunkInFlight(): void {
		$scanId = $this->started();
		$answered = null;
		$this->reader->onRead = function () use ($scanId, &$answered): void {
			$this->reader->onRead = null;
			$answered = $this->scans()->stop($this->user(), $scanId)['state'];
		};

		$status = $this->worked();

		$this->assertSame('stopping', $answered);
		$this->assertSame(['stopped', true, true], [$status['state'], $status['stopped'], $status['done']]);
		$this->assertSame([1, 2], $this->reader->reads);
		$this->assertSame('stopped', $this->scans()->resume($this->user(), $scanId)['state']);
		$this->assertSame([false], array_column($this->scans()->latest($this->user())['folders'], 'scanned'));
	}

	// spec: SELFOLDERS-002.15
	public function testPauseAndStopHoldAtOnceWhenNoWorkerHoldsTheRun(): void {
		$scanId = $this->started();

		$this->assertSame('paused', $this->scans()->pause($this->user(), $scanId)['state']);
		$this->assertSame('stopped', $this->scans()->stop($this->user(), $scanId)['state']);
		$this->assertSame('stopped', $this->scans()->pause($this->user(), $scanId)['state'], 'an ended run stays ended');
		$this->assertSame([], $this->reader->reads);
	}

	// spec: SELFOLDERS-002.15
	public function testAPauseOfAWorkerThatDiedHoldsOnceItsLeaseLapsed(): void {
		$scanId = $this->started();
		$this->runStore->save('anna', new ServerRun(ScanRuns::KIND, $scanId, RunState::Running, lease: WorkerLease::from('dead', $this->clock->now)));
		$this->assertSame('pausing', $this->scans()->pause($this->user(), $scanId)['state']);

		$this->clock->now += WorkerLease::SECONDS;

		$this->assertSame('paused', $this->worked()['state']);
		$this->assertSame([], $this->reader->reads);
	}

	// spec: SELFOLDERS-002.15
	public function testResumeTakesAPauseBackThatHasNotHeldYet(): void {
		$scanId = $this->started();
		$this->reader->onRead = function () use ($scanId): void {
			$this->reader->onRead = null;
			$this->scans()->pause($this->user(), $scanId);
			$this->scans()->resume($this->user(), $scanId);
		};

		$this->assertSame('done', $this->worked()['state']);
	}

	// spec: SELFOLDERS-002.38
	public function testAnUnreadablePhotoDoesNotEndTheRun(): void {
		$this->started();
		$this->reader->unreadable = [3];

		$status = $this->worked();

		$this->assertSame('done', $status['state']);
		$this->assertTrue(array_column($this->scans()->latest($this->user())['copies'], 'unreadable', 'fileId')[3]);
	}

	// spec: SELFOLDERS-002.38
	public function testTheThirdBrokenChunkInARowEndsTheRunAndResumeGoesOn(): void {
		$scanId = $this->started();
		$this->reader->onRead = static fn (): never => throw new \RuntimeException('database gone');
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects($this->exactly(3))->method('error');

		$states = [$this->worked($logger)['state'], $this->worked($logger)['state'], $this->worked($logger)['state']];

		$this->assertSame(['running', 'running', 'failed'], $states);
		$this->assertSame([], $this->scans()->users());
		$this->assertSame('failed', $this->state());
		$this->reader->onRead = null;
		$this->reader->reads = [];
		$this->assertSame('running', $this->scans()->resume($this->user(), $scanId)['state']);
		$this->assertSame('done', $this->worked()['state']);
		$this->assertReadOnce([1, 2, 3, 4, 5, 10]);
	}

	// spec: SELFOLDERS-002.38
	public function testASavedChunkStartsTheCountOfBrokenOnesAgain(): void {
		$scanId = $this->started();
		$break = static fn (): never => throw new \RuntimeException('database gone');
		foreach ([$break, $break, null, $break, $break] as $hook) {
			$this->reader->onRead = $hook;
			$this->scans()->run($this->user(), $scanId);
		}

		$this->assertSame('running', $this->state());
	}

	// spec: SELFOLDERS-002.38
	public function testAWorkerThatDiesOverAndOverEndsTheRun(): void {
		$scanId = $this->started();
		$this->runStore->save('anna', new ServerRun(ScanRuns::KIND, $scanId, RunState::Running, failures: 2, lease: new WorkerLease('dead', $this->clock->now)));

		$this->assertSame('failed', $this->worked()['state']);
		$this->assertSame([], $this->reader->reads);
	}

	// spec: SELFOLDERS-002.39
	public function testTheRunOfOneUserNeverShowsForAnother(): void {
		$scanId = $this->started();
		$bert = $this->user('bert');

		$this->assertSame('running', $this->state());
		$this->assertNull($this->scans()->current($bert));
		$this->assertNull($this->scans()->latest($bert)['scan']);
		foreach (['run', 'pause', 'resume', 'stop'] as $action) {
			try {
				$this->scans()->{$action}($bert, $scanId);
				$this->fail("$action reached the run of another user");
			} catch (ScanNotFoundException $refused) {
				$this->assertSame("no scan $scanId", $refused->getMessage());
			}
		}
		$this->scans()->dismiss($bert);
		$this->assertSame('running', $this->state());
		$this->assertSame([], $this->reader->reads);
	}

	// spec: SELFOLDERS-002.40
	public function testAStartWhileARunIsOnJoinsIt(): void {
		$scanId = $this->started();
		$this->scans()->run($this->user(), $scanId);

		$joined = $this->scans()->start($this->user(), [100]);

		$this->assertSame([$scanId, 'running', 2], [$joined['scanId'], $joined['state'], $joined['passes']['copies']['done']]);
	}

	// spec: SELFOLDERS-002.40
	public function testAStartAfterAnEndedRunReplacesItAndAMalformedOneKeepsIt(): void {
		$scanId = $this->started();
		$this->worked();

		try {
			$this->scans()->start($this->user(), [999]);
			$this->fail('accepted an unknown folder');
		} catch (InvalidRequestException) {
			$this->assertSame([$scanId, 'done'], [$this->scans()->current($this->user())['scanId'] ?? null, $this->state()]);
		}
		$again = $this->scans()->start($this->user(), [100]);

		$this->assertNotSame($scanId, $again['scanId']);
		$this->assertSame('running', $this->state());
	}

	// spec: SELFOLDERS-002.40
	public function testAStartStillListingShowsNoRunAndRefusesASecondOneUntilItsLeaseLapsed(): void {
		$this->runStore->save('anna', new ServerRun(ScanRuns::KIND, '', RunState::Running, lease: WorkerLease::from('listing', $this->clock->now)));

		$this->assertNull($this->state());
		try {
			$this->started();
			$this->fail('started a second scan');
		} catch (ScanStartingException) {
			$this->assertSame([], $this->store->files('anna'));
		}
		$this->clock->now += WorkerLease::SECONDS;
		$this->started();

		$this->assertSame('running', $this->state());
	}

	// spec: SELFOLDERS-002.40
	public function testAListingLongerThanTheLeaseStillStartsItsScan(): void {
		$this->listing->meanwhile = function (): void {
			$this->clock->now += WorkerLease::SECONDS;
			$this->assertNull($this->scans()->step($this->user(), 240));
			$this->assertNull($this->runStore->load('anna', ScanRuns::KIND));
		};

		$started = $this->scans()->start($this->user(), [100]);

		$this->assertSame('running', $started['state']);
		$this->assertSame($started['scanId'], $this->runStore->load('anna', ScanRuns::KIND)?->id);
	}

	// spec: SELFOLDERS-002.40
	public function testTheStartThatListedLastIsTheOneThatRuns(): void {
		$this->listing->meanwhile = function (): void {
			$this->clock->now += WorkerLease::SECONDS;
			$this->started();
		};

		$last = $this->started();

		$this->assertSame($last, $this->scans()->current($this->user())['scanId'] ?? null);
		$this->assertSame('done', $this->scans()->step($this->user(), 240)['state'] ?? null);
	}

	// spec: SELFOLDERS-002.40
	public function testAStartThatFailsLateLeavesTheRunOfAnotherOneAlone(): void {
		$other = null;
		$this->listing->meanwhile = function () use (&$other): void {
			$this->clock->now += WorkerLease::SECONDS;
			$other = $this->started();
			throw new \RuntimeException('the listing broke');
		};

		try {
			$this->started();
			$this->fail('the broken listing started a scan');
		} catch (\RuntimeException $failure) {
			$this->assertSame('the listing broke', $failure->getMessage());
		}

		$this->assertSame([$other, 'running'], [$this->scans()->current($this->user())['scanId'] ?? null, $this->state()]);
	}

	// spec: SELFOLDERS-002.39
	public function testTheLongestUserIdCanScan(): void {
		$user = $this->user(str_repeat('a', 64));

		$this->scans()->start($user, [100]);

		$this->assertSame('done', $this->scans()->step($user, 240)['state'] ?? null);
	}

	// spec: SELFOLDERS-002.40
	public function testAStartThatDiedWhileListingIsForgottenByTheNextWorker(): void {
		$this->runStore->save('anna', new ServerRun(ScanRuns::KIND, '', RunState::Running, lease: new WorkerLease('dead', $this->clock->now)));

		$this->assertNull($this->scans()->step($this->user(), 240));

		$this->assertSame([], $this->scans()->users());
		$this->assertNull($this->runStore->load('anna', ScanRuns::KIND));
	}

	// spec: SELFOLDERS-002.41
	public function testAnEndedRunStaysUntilItIsDismissedAndARunningOneCannotBe(): void {
		$scanId = $this->started();
		$this->scans()->dismiss($this->user());
		$this->assertSame('running', $this->state());

		$this->worked();
		$this->assertSame('done', $this->state());
		$this->scans()->dismiss($this->user());

		$this->assertNull($this->state());
		$latest = $this->scans()->latest($this->user())['scan'];
		$this->assertSame([$scanId, 'done', true], [$latest['scanId'] ?? null, $latest['state'] ?? null, $latest['done'] ?? null]);
	}

	// spec: SELFOLDERS-002.16
	public function testAScanLeftFromBeforeTheServerRunIsOfferedForResume(): void {
		$scanId = $this->started();
		$this->scans()->run($this->user(), $scanId);
		$this->runStore->forget('anna', ScanRuns::KIND);

		$this->assertNull($this->state());
		$this->assertSame('failed', $this->scans()->latest($this->user())['scan']['state'] ?? null);
		$this->assertSame('running', $this->scans()->resume($this->user(), $scanId)['state']);
		$this->assertSame('done', $this->worked()['state']);
		$this->assertReadOnce([1, 2, 3, 4, 5, 10]);
	}

	// spec: SELFOLDERS-001.6
	public function testWithoutAScanThereIsNoRunAndNothingToDo(): void {
		$this->assertNull($this->state());
		$this->assertNull($this->scans()->step($this->user(), 240));
		$this->assertSame(['scan' => null, 'folders' => [], 'copies' => []], $this->scans()->latest($this->user()));
	}

	// spec: SELFOLDERS-002.39
	public function testARunWhoseEveryFolderIsGoneIsForgotten(): void {
		$this->started();
		$this->store->forgetFolder('anna', 100);

		$this->assertNull($this->state());
		$this->assertNull($this->scans()->step($this->user(), 240));
		$this->assertSame([], $this->scans()->users());
	}
}
