<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Preview;

/** Decodes the bytes of a rendered preview into its pixels. */
interface PreviewPixels {
	/** The pixels, or null when the bytes are no image this server decodes. */
	public function read(string $bytes): ?PixelGrid;
}
