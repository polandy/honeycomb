<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

/** The limits of the routes that ask Immich, per user and route (IMMICH-004.41). */
final class ReadRateLimit {
	/** Requests a user may send to one route that asks Immich per period. */
	public const int LIMIT = 600;
	/** Requests a user may send to the image route per period; a grid asks for many. */
	public const int IMAGE_LIMIT = 6_000;
	/** The period of the limits in seconds. */
	public const int PERIOD_SECONDS = 60;
}
