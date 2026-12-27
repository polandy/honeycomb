<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Support;

use OCP\IDBConnection;

/** The transactions open on Nextcloud's own database connection. */
final class DatabaseTransactions implements OpenTransactions {
	/** @psalm-suppress PossiblyUnusedMethod Nextcloud constructs it through its alias. */
	public function __construct(
		private IDBConnection $db,
	) {
	}

	#[\Override]
	public function any(): bool {
		return $this->db->inTransaction();
	}

	#[\Override]
	public function rollBack(): void {
		$this->db->rollBack();
	}
}
