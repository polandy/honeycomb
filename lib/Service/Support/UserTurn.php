<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Support;

use OCP\Lock\LockedException;

/** Lets one request per user and task compute and one more wait, over all tabs and devices; a newer one of the same page ends the older (DUPLICATES-009). */
final class UserTurn {
	/** How long the one waiting request holds its worker before it is turned away. */
	public const int WAIT_SECONDS = 2;
	private const string COMPUTES = 'computes';
	private const string WAITS = 'waits';

	public function __construct(
		private SlottedLock $lock,
		private LockWait $wait,
	) {
	}

	/**
	 * Runs `$work` as the user's only request of `$task`, handing it a check to call between its steps.
	 * @template T
	 * @param ?string $page the page that asks, null when it did not say
	 * @param \Closure(\Closure(): void): T $work
	 * @return T
	 * @throws TurnTakenException when two requests are ahead, the wait is over, or a newer one of `$page` took the place of this one
	 */
	public function run(string $task, string $userId, ?string $page, \Closure $work): mixed {
		try {
			$held = $this->lock->acquire(self::name($task, $userId, self::COMPUTES));
		} catch (LockedException) {
			$held = $this->waited($task, $userId, $page);
		}
		try {
			return $work(function () use ($task, $userId, $page): void {
				if ($page !== null && $this->lock->isHeld(self::name($task, $userId, $page))) {
					throw new TurnTakenException('A newer request of the same page waits');
				}
			});
		} finally {
			$this->lock->release($held);
		}
	}

	/**
	 * The keys of the computing request's lock, once it ended, waited for as the user's only waiting one.
	 * @return list<string>
	 * @throws TurnTakenException
	 */
	private function waited(string $task, string $userId, ?string $page): array {
		$held = [];
		try {
			$held = $this->lock->acquire(self::name($task, $userId, self::WAITS));
			if ($page !== null) {
				$held = [...$held, ...$this->lock->acquire(self::name($task, $userId, $page))];
			}
			return $this->wait->run(self::WAIT_SECONDS, fn (): array => $this->lock->acquire(self::name($task, $userId, self::COMPUTES)));
		} catch (LockedException $e) {
			throw new TurnTakenException('Another request of the user computes', previous: $e);
		} finally {
			$this->lock->release($held);
		}
	}

	/** The lock of a user's computing request, of the waiting one, or of a page while its newer request waits. */
	private static function name(string $task, string $userId, string $what): string {
		return "$task/$what/$userId";
	}
}
