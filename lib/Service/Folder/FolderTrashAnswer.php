<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Folder;

/** The outcome of *Delete folder…* and, for a partial one, the files that stayed. */
final readonly class FolderTrashAnswer {
	/** @param list<string> $stayed the paths below the user's files that stayed */
	public function __construct(
		public FolderTrashOutcome $outcome,
		public array $stayed = [],
	) {
	}

	/**
	 * The body: `result` for a done delete, `error` for a refusal (ADR 0118).
	 * @return array{result: string, stayed?: list<string>}|array{error: string}
	 */
	public function body(): array {
		return match ($this->outcome) {
			FolderTrashOutcome::Trashed => ['result' => $this->outcome->value],
			FolderTrashOutcome::Partial => ['result' => $this->outcome->value, 'stayed' => $this->stayed],
			default => ['error' => $this->outcome->value],
		};
	}
}
