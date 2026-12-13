<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\ImmichCopy;

/** The size and SHA-1 of the bytes a stream passed so far, Immich's checksum being the SHA-1 of the original. */
final class StreamCount {
	public int $size = 0;
	private \HashContext $hash;

	public function __construct() {
		/** @psalm-suppress WeakHash Immich's checksum is the SHA-1 of the original. */
		$this->hash = hash_init('sha1');
	}

	/** Counts the bytes. */
	public function add(string $bytes): void {
		hash_update($this->hash, $bytes);
		$this->size += strlen($bytes);
	}

	/** The SHA-1 so far, base64 as Immich gives it. */
	public function checksum(): string {
		return base64_encode(hash_final(hash_copy($this->hash), true));
	}
}
