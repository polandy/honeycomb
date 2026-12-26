<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Sidecar;

use OCA\Honeycomb\Domain\Store\FlagStore;
use OCA\Honeycomb\Service\Files\UserPhotos;
use OCP\DB\Exception as DbException;
use OCP\IUser;
use Psr\Log\LoggerInterface;

/** Records the ETag a save gave a sidecar on the flag rows of its members, in the request of the save (ADR 0056). */
final class MemberEtags {
	public function __construct(
		private FlagStore $flags,
		private UserPhotos $photos,
		private LoggerInterface $logger,
	) {
	}

	/**
	 * Records each ETag where the user may set the photo's flag and it has a row; a failure is logged, as the sidecars are saved.
	 * @param array<int, string> $etags by the member's file id
	 * @return list<int> the file ids recorded
	 */
	public function record(IUser $user, array $etags): array {
		if ($etags === []) {
			return [];
		}
		$rateable = $this->photos->rateable($user, array_keys($etags));
		$allowed = array_filter($etags, static fn (int $fileId): bool => $rateable[$fileId] ?? false, ARRAY_FILTER_USE_KEY);
		try {
			return $allowed === [] ? [] : $this->flags->setSidecarEtags($allowed);
		} catch (DbException $e) {
			$this->logger->warning('Could not record the ETags of the saved sidecars', ['exception' => $e]);
			return [];
		}
	}
}
