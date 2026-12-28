<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** A photo of a tag run was left as it was (SELFOLDERS-004.9). */
final class PhotoNotTaggedException extends \RuntimeException {
	/** @param ?string $path where the photo lies now, null when it is gone */
	public function __construct(
		public readonly TagFailure $failure,
		public readonly ?string $path,
		?\Throwable $previous = null,
	) {
		parent::__construct("The photo was not tagged: {$failure->value}", 0, $previous);
	}
}
