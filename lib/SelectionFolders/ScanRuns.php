<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Service\Support\UserRuns;
use OCP\IUser;

/**
 * The scan as the user's server run: it goes on with the page closed, one worker at a time (SELFOLDERS-002, ADR 0133).
 * @psalm-import-type Status from ScanReport
 * @psalm-import-type Folder from ScanReport
 * @psalm-import-type Copy from ScanReport
 * @psalm-type RunStatus = Status&array{state: string}
 */
final readonly class ScanRuns implements UserRuns {
	/** The kind of the scan's run. */
	public const string KIND = 'scan';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private ScanService $scans,
		private ScanStart $starts,
		private ServerRuns $runs,
		private RunGuard $guard,
	) {
	}

	/**
	 * Starts a scan of the folders and its run; while a run is on it answers that one and starts nothing.
	 * @return RunStatus
	 * @throws InvalidRequestException for folders `ScanService::start` refuses; the run there was stays
	 * @throws ScanStartingException while another start still lists
	 * @throws TagRunOnException during a tag run
	 */
	public function start(IUser $user, mixed $folders): array {
		$this->runs->start($user->getUID(), self::KIND, function () use ($user, $folders): string {
			$this->guard->ensureNoTagRun($user->getUID());
			return $this->starts->start($user, $folders)['scanId'];
		});
		return $this->current($user) ?? throw new ScanStartingException('Another start still lists the folders');
	}

	/**
	 * Works on the scan for one chunk, unless another worker does, and answers it.
	 * @return RunStatus
	 * @throws ScanNotFoundException
	 */
	public function run(IUser $user, string $scanId): array {
		$this->scans->scan($user->getUID(), $scanId);
		return $this->step($user, 0) ?? $this->status($user, $scanId);
	}

	/** @return ?RunStatus */
	#[\Override]
	public function step(IUser $user, int $seconds): ?array {
		$this->runs->step($user->getUID(), self::KIND, $seconds, fn (string $scanId): bool => $this->scans->run($user, $scanId)['done']);
		return $this->current($user);
	}

	/**
	 * Pauses the scan after the chunk in flight.
	 * @return RunStatus
	 * @throws ScanNotFoundException
	 */
	public function pause(IUser $user, string $scanId): array {
		return $this->asked($user, $scanId, RunState::Paused);
	}

	/**
	 * Stops the scan after the chunk in flight; the folders matched so far stay.
	 * @return RunStatus
	 * @throws ScanNotFoundException
	 */
	public function stop(IUser $user, string $scanId): array {
		return $this->asked($user, $scanId, RunState::Stopped);
	}

	/**
	 * Lets a paused or failed scan go on from its place, also one left without a run.
	 * @return RunStatus
	 * @throws ScanNotFoundException
	 * @throws TagRunOnException during a tag run
	 */
	public function resume(IUser $user, string $scanId): array {
		$userId = $user->getUID();
		if ($this->scans->status($user, $scanId)['done'] === false) {
			$this->guard->ensureNoTagRun($userId);
			$this->runs->adopt($userId, self::KIND, $scanId);
			$this->runs->resume($userId, self::KIND);
		}
		return $this->status($user, $scanId);
	}

	/**
	 * The user's run, on or ended and not dismissed; null without one. A run whose scan is gone is forgotten.
	 * @return ?RunStatus
	 */
	public function current(IUser $user): ?array {
		$userId = $user->getUID();
		$run = $this->runs->find($userId, self::KIND);
		if ($run === null || $run->id === '') {
			return null;
		}
		try {
			return $this->status($user, $run->id);
		} catch (ScanNotFoundException) {
			$this->runs->forget($userId, self::KIND);
			return null;
		}
	}

	/**
	 * The last scan with the facts of every copy matched, and the state of its run.
	 * @return array{scan: ?RunStatus, folders: list<Folder>, copies: list<Copy>}
	 */
	public function latest(IUser $user): array {
		$latest = $this->scans->latest($user);
		return ['scan' => $latest['scan'] === null ? null : $this->withState($user, $latest['scan'])] + $latest;
	}

	/** Forgets the user's ended run on every device; one that is on stays. */
	public function dismiss(IUser $user): void {
		$this->runs->dismiss($user->getUID(), self::KIND);
	}

	#[\Override]
	public function forget(string $userId): void {
		$this->runs->forget($userId, self::KIND);
	}

	#[\Override]
	public function users(): array {
		return $this->runs->users(self::KIND);
	}

	/**
	 * @return RunStatus
	 * @throws ScanNotFoundException
	 */
	private function asked(IUser $user, string $scanId, RunState $asked): array {
		$this->scans->scan($user->getUID(), $scanId);
		$this->runs->ask($user->getUID(), self::KIND, $asked);
		return $this->status($user, $scanId);
	}

	/**
	 * @return RunStatus
	 * @throws ScanNotFoundException
	 */
	private function status(IUser $user, string $scanId): array {
		return $this->withState($user, $this->scans->status($user, $scanId));
	}

	/**
	 * The scan with its run's state; a run that stopped marks its scan stopped. Without a run an unfinished scan reads failed, so the page offers *Resume*.
	 * @param Status $scan
	 * @return RunStatus
	 */
	private function withState(IUser $user, array $scan): array {
		$run = $this->runs->find($user->getUID(), self::KIND);
		if ($run === null || $run->id !== $scan['scanId']) {
			$ended = $scan['stopped'] ? RunState::Stopped : RunState::Done;
			return ['state' => ($scan['done'] ? $ended : RunState::Failed)->value] + $scan;
		}
		if ($run->state === RunState::Stopped && !$scan['stopped']) {
			$scan = $this->scans->stop($user, $scan['scanId']);
		}
		return ['state' => $run->shown()] + $scan;
	}
}
