<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Files;

use OCP\Files\Search\ISearchQuery;
use OCP\IUser;

/** A folder search for the nodes that meet one condition, unlimited and unordered; the OCP has the interface only (ADR 0038). */
final class FolderSearch implements ISearchQuery {
	public function __construct(
		private readonly IUser $user,
		private readonly SearchComparison $comparison,
	) {
	}

	#[\Override]
	public function getSearchOperation(): SearchComparison {
		return $this->comparison;
	}

	#[\Override]
	public function getLimit(): int {
		return 0;
	}

	#[\Override]
	public function getOffset(): int {
		return 0;
	}

	#[\Override]
	public function getOrder(): array {
		return [];
	}

	#[\Override]
	public function getUser(): IUser {
		return $this->user;
	}

	#[\Override]
	public function limitToHome(): bool {
		return false;
	}

	#[\Override]
	public function getSelectFields(): array {
		return [];
	}
}
