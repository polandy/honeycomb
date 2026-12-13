<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\ImmichCopy;

/** A picture's copy failed for a reason the answer names; nothing of it is left under a real name. */
final class CopyFailedException extends \RuntimeException {
	public function __construct(
		public readonly CopyFailure $failure,
		string $detail = '',
		?\Throwable $previous = null,
	) {
		parent::__construct($detail === '' ? $failure->value : $detail, 0, $previous);
	}
}
