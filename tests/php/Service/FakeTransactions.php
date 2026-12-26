<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service;

use OCA\Honeycomb\Service\Support\OpenTransactions;

/** The transactions open on a request's connection, counted in memory. */
final class FakeTransactions implements OpenTransactions {
	/** @param ?\Closure(): void $onRollBack runs at each rollback */
	public function __construct(
		public int $open = 0,
		private ?\Closure $onRollBack = null,
	) {
	}

	#[\Override]
	public function any(): bool {
		return $this->open > 0;
	}

	#[\Override]
	public function rollBack(): void {
		$this->open--;
		if ($this->onRollBack !== null) {
			($this->onRollBack)();
		}
	}
}
