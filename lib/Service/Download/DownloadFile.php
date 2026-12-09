<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Download;

use OCP\Files\File;

/** One file of a download under its name in the ZIP. */
final readonly class DownloadFile {
	public function __construct(
		public string $name,
		public File $file,
	) {
	}
}
