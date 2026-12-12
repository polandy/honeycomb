<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Hash;

use OCP\IUser;

/** The pixels a visual hash is taken from: a photo's small grid tier reduced to the hash's grid (ADR 0098). */
interface PreviewPixels {
	/**
	 * `DifferenceHash::COLUMNS` × `DifferenceHash::ROWS` RGB values of the user's photo `$fileId`, row by row.
	 * @return list<int>
	 * @throws \Exception when the photo is gone or its preview cannot be rendered or decoded
	 */
	public function of(IUser $user, int $fileId): array;
}
