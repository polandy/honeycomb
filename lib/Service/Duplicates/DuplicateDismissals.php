<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Duplicates;

use OCA\Honeycomb\Domain\InvalidRequestException;
use OCA\Honeycomb\Domain\Reason;
use OCA\Honeycomb\Domain\Store\DuplicateDismissalStore;
use OCP\AppFramework\Utility\ITimeFactory;

/** Marks a duplicate group *Not duplicates* for a user, by the group's fingerprint (DUPLICATES-005.7). */
final readonly class DuplicateDismissals {
	private const string FINGERPRINT = '/^[0-9a-f]{64}$/';

	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it. */
	public function __construct(
		private DuplicateDismissalStore $store,
		private ITimeFactory $time,
	) {
	}

	/**
	 * Stores the dismissal of the group `$id`.
	 * @throws InvalidRequestException when `$id` is no group id
	 * @throws \OCP\DB\Exception
	 */
	public function dismiss(string $userId, string $id): void {
		if (preg_match(self::FINGERPRINT, $id) !== 1) {
			throw InvalidRequestException::because(Reason::BadValue, 'the group id is no SHA-256');
		}
		$this->store->dismiss($userId, $id, $this->time->getTime());
	}
}
