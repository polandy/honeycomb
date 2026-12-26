<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Support;

/** The database transactions open on this request's connection, injected so that unit tests need no database. */
interface OpenTransactions {
	/** Whether a transaction is open. */
	public function any(): bool;

	/** Rolls back the innermost open transaction. */
	public function rollBack(): void;
}
