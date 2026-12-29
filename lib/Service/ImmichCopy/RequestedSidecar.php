<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\ImmichCopy;

/** What a copy request says of its picture's sidecar (IMMICH-008.17, .28). */
final readonly class RequestedSidecar {
	public function __construct(
		/** The sidecar to write with the copy, null for none or one that follows it. */
		public ?string $bytes,
		/** Whether the browser writes the sidecar after the copy, from the placed file. */
		public bool $follows,
		/** Whether the browser wrote the sidecar found now, false for another program's, null while it does not say. */
		public ?bool $written,
	) {
	}

	/** Whether the picture has a decision for a sidecar to hold. */
	public function isDecided(): bool {
		return $this->follows || $this->bytes !== null;
	}
}
