<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\BackgroundJob;

use OCA\Honeycomb\Immich\Connections;
use OCA\Honeycomb\Immich\ImmichException;
use OCA\Honeycomb\Immich\KindClassification;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJobList;
use OCP\BackgroundJob\QueuedJob;
use OCP\IUserManager;
use Psr\Log\LoggerInterface;

/** Classifies the assets of one Immich connection for one bounded run and queues itself while pages are left (IMMICH-006, ADR 0077). */
final class ClassifyImmichAssets extends QueuedJob {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it from the job list. */
	public function __construct(
		ITimeFactory $time,
		private Connections $connections,
		private KindClassification $classification,
		private IJobList $jobs,
		private IUserManager $users,
		private LoggerInterface $logger,
	) {
		parent::__construct($time);
	}

	/**
	 * The argument of a connection's run; the same for every queue, so a queued run is found by it.
	 * @return array{userId: string, connectionId: string}
	 */
	public static function argument(string $userId, string $connectionId): array {
		return ['userId' => $userId, 'connectionId' => $connectionId];
	}

	/** @param mixed $argument as `argument()` gives it */
	#[\Override]
	protected function run($argument): void {
		$userId = is_array($argument) ? ($argument['userId'] ?? null) : null;
		$connectionId = is_array($argument) ? ($argument['connectionId'] ?? null) : null;
		if (!is_string($userId) || !is_string($connectionId)) {
			$this->logger->warning('Immich classification job without a user and a connection', ['argument' => $argument]);
			return;
		}
		if (!$this->users->userExists($userId)) {
			// The file may name a deleted user for a while; their rows are gone and stay gone.
			return;
		}
		try {
			$more = $this->classification->run($this->connections->find($userId, $connectionId));
		} catch (ImmichException $failure) {
			$this->logger->warning('Immich classification of connection {connection} stopped ({error}); the hourly job goes on with it', ['connection' => $connectionId, 'error' => $failure->error->value]);
			return;
		}
		if ($more) {
			$this->jobs->add(self::class, self::argument($userId, $connectionId));
		}
	}
}
