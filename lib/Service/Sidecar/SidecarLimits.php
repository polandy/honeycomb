<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Sidecar;

/** The most a sidecar request may carry (ADR 0017). */
final class SidecarLimits {
	public const int MAX_ITEMS = 1000;
	public const int MAX_BYTES = 1_048_576;
	/** The most decoded bytes of all sidecars of one request, saved or answered. */
	public const int MAX_REQUEST_BYTES = 16 * 1024 * 1024;
	/** The least a packet can be: its wrapper, `rdf:RDF` and closing tags. */
	public const int MIN_BYTES = 64;
}
