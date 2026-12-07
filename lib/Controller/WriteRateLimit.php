<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Controller;

/** The per-user limit of every route that writes, far above what one person culling sends (ADR 0031). */
final class WriteRateLimit {
	/** Requests a user may send to one write route per period. */
	public const int LIMIT = 600;
	/** The period of the limit in seconds. */
	public const int PERIOD_SECONDS = 60;
	/** Warm-up requests a user may send per period: four clients' worth of cached answers a second (IMAGES-001.21). */
	public const int WARM_LIMIT = 3000;
	/** Browser error reports a user may send per period: a page in an error loop stops early (ADR 0087). */
	public const int CLIENT_ERROR_LIMIT = 10;
}
