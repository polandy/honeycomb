<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

use OCA\Honeycomb\Domain\WorkerLease;
use OCA\Honeycomb\Service\Support\UserJobLock;
use OCA\Honeycomb\Service\Support\UserLockKey;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Security\ISecureRandom;
use Psr\Log\LoggerInterface;

/** Runs a user's work of any kind a chunk at a time, one worker at a time, whoever asks: the open page or the cron job (ADR 0133). */
final readonly class ServerRuns {
	private const int TOKEN_LENGTH = 16;
	private const string LOCK_PREFIX = 'honeycomb/selection-run/';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private ServerRunStore $store,
		private UserJobLock $lock,
		private ITimeFactory $time,
		private ISecureRandom $random,
		private LoggerInterface $logger,
	) {
	}

	/** The user's run of the kind, null without one. */
	public function find(string $userId, string $kind): ?ServerRun {
		return $this->store->load($userId, $kind);
	}

	/** Whether the user's run of the kind works or is paused; one its start abandoned is not on. */
	public function isOn(string $userId, string $kind): bool {
		$run = $this->find($userId, $kind);
		return $run?->isOn() === true && !$run->isAbandoned($this->time->getTime());
	}

	/** Whether a worker holds the user's run of the kind now. */
	public function isHeld(string $userId, string $kind): bool {
		return $this->find($userId, $kind)?->lease?->openAt($this->time->getTime()) === true;
	}

	/**
	 * Starts a run of what `$prepare` answers the id of, in place of an ended one; a failed `$prepare` leaves the run there was, and of two at once the last to end runs. Prepares nothing while a run is on.
	 * @param \Closure(): string $prepare
	 */
	public function start(string $userId, string $kind, \Closure $prepare): void {
		$token = $this->token();
		$before = $this->find($userId, $kind);
		$begun = $this->locked($userId, $kind, function (?ServerRun $run) use ($userId, $kind, $token): bool {
			$now = $this->time->getTime();
			if ($run?->isOn() === true && !$run->isAbandoned($now)) {
				return false;
			}
			$this->store->save($userId, new ServerRun($kind, '', RunState::Running, lease: WorkerLease::from($token, $now)));
			return true;
		});
		if (!$begun) {
			return;
		}
		try {
			$id = $prepare();
		} catch (\Throwable $failure) {
			$this->change($userId, $kind, static fn (ServerRun $run): ?ServerRun => match (true) {
				!$run->heldBy($token) => $run,
				$before?->isOn() === false => $before,
				default => null,
			});
			throw $failure;
		}
		$this->locked($userId, $kind, function (?ServerRun $run) use ($userId, $kind, $token, $id): void {
			// Another worker may have forgotten or replaced the run of a listing that outlived its lease.
			$named = $run?->heldBy($token) === true ? $run->named($id)->released() : new ServerRun($kind, $id, RunState::Running);
			$this->store->save($userId, $named);
		});
	}

	/** Asks the user's run to pause or stop after the chunk in flight, at once when no worker holds it. */
	public function ask(string $userId, string $kind, RunState $asked): void {
		$this->change($userId, $kind, fn (ServerRun $run): ServerRun => $run->asking($asked, $this->time->getTime()));
	}

	/** Lets the user's paused or failed run go on. */
	public function resume(string $userId, string $kind): void {
		$this->change($userId, $kind, static fn (ServerRun $run): ServerRun => $run->resumed());
	}

	/** Takes up work a run is missing for, as from before the runs existed. */
	public function adopt(string $userId, string $kind, string $id): void {
		$this->locked($userId, $kind, function (?ServerRun $run) use ($userId, $kind, $id): void {
			if ($run === null) {
				$this->store->save($userId, new ServerRun($kind, $id, RunState::Running));
			}
		});
	}

	/** Forgets the user's ended run; one that is on stays. */
	public function dismiss(string $userId, string $kind): void {
		$this->locked($userId, $kind, function (?ServerRun $run) use ($userId, $kind): void {
			if ($run?->isOn() === false) {
				$this->store->forget($userId, $kind);
			}
		});
	}

	/** Forgets the user's run whatever its state. */
	public function forget(string $userId, string $kind): void {
		$this->store->forget($userId, $kind);
	}

	/** @return list<string> the users whose run of the kind has work left */
	public function users(string $kind): array {
		return $this->store->usersRunning($kind);
	}

	/**
	 * Goes on with the user's run, one chunk and further ones for at most `$seconds`; a run another worker holds is left alone. A chunk that throws is logged and tried again by a later worker.
	 * @param \Closure(string): bool $chunk works on the run's id for one chunk and answers whether the work is finished
	 */
	public function step(string $userId, string $kind, int $seconds, \Closure $chunk): void {
		$token = $this->token();
		$deadline = $this->time->getTime() + $seconds;
		$run = $this->claim($userId, $kind, $token);
		while ($run?->heldBy($token) === true) {
			try {
				$finished = $chunk($run->id);
			} catch (\Throwable $failure) {
				$this->logger->error('A chunk of a server run failed; it is tried again', ['user' => $userId, 'kind' => $kind, 'exception' => $failure]);
				$this->changeHeld($userId, $kind, $token, static fn (ServerRun $held): ServerRun => $held->broken());
				return;
			}
			$run = $this->changeHeld($userId, $kind, $token, fn (ServerRun $held): ServerRun => $held->worked($finished, WorkerLease::from($token, $this->time->getTime())));
			if ($this->time->getTime() >= $deadline) {
				break;
			}
		}
		$this->changeHeld($userId, $kind, $token, static fn (ServerRun $held): ServerRun => $held->released());
	}

	/** The run as `$token` finds or takes it; one its start abandoned is forgotten. */
	private function claim(string $userId, string $kind, string $token): ?ServerRun {
		$now = $this->time->getTime();
		return $this->change($userId, $kind, static fn (ServerRun $run): ?ServerRun => $run->isAbandoned($now) ? null : $run->claimed(WorkerLease::from($token, $now), $now));
	}

	/**
	 * Changes the run while `$token` holds it; one another worker took meanwhile stays as it is.
	 * @param \Closure(ServerRun): ServerRun $change
	 */
	private function changeHeld(string $userId, string $kind, string $token, \Closure $change): ?ServerRun {
		return $this->change($userId, $kind, static fn (ServerRun $run): ServerRun => $run->heldBy($token) ? $change($run) : $run);
	}

	/**
	 * Saves what `$change` makes of the user's run, or forgets it for null, and answers it.
	 * @param \Closure(ServerRun): ?ServerRun $change
	 */
	private function change(string $userId, string $kind, \Closure $change): ?ServerRun {
		return $this->locked($userId, $kind, function (?ServerRun $run) use ($userId, $kind, $change): ?ServerRun {
			if ($run === null) {
				return null;
			}
			$changed = $change($run);
			if ($changed === null) {
				$this->store->forget($userId, $kind);
			} elseif ($changed !== $run) {
				$this->store->save($userId, $changed);
			}
			return $changed;
		});
	}

	/** The lock each read and write of the user's run of the kind holds; a kind has at most 7 characters. */
	public static function lockKey(string $userId, string $kind): string {
		return UserLockKey::of(self::LOCK_PREFIX . "$kind/", $userId);
	}

	/**
	 * Runs `$action` on the user's run while no other read and write of it runs.
	 * @template T
	 * @param \Closure(?ServerRun): T $action
	 * @return T
	 */
	private function locked(string $userId, string $kind, \Closure $action): mixed {
		return $this->lock->run(self::lockKey($userId, $kind), fn (): mixed => $action($this->store->load($userId, $kind)));
	}

	private function token(): string {
		return $this->random->generate(self::TOKEN_LENGTH, ISecureRandom::CHAR_ALPHANUMERIC);
	}
}
