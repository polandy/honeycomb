<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Hash;

use OCA\Honeycomb\Domain\ContentHash;
use OCA\Honeycomb\Domain\VisualHash;
use OCP\IUser;

/** Takes the hashes of one photo file of the user (ADR 0097). */
interface HashSource {
	/**
	 * The SHA-256 of the file's bytes, with its current etag and size.
	 * @throws HashFailedException when the file is no photo of the user or cannot be read
	 */
	public function content(IUser $user, int $fileId): ContentHash;

	/**
	 * The visual hash of the file's small preview, with its current etag.
	 * @throws HashFailedException when the file is no photo of the user or its preview cannot be rendered or decoded
	 */
	public function visual(IUser $user, int $fileId): VisualHash;
}
