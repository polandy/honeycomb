<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** The sizes every package checks a request against. */
final class Limits {
<<<<<<< HEAD
	/** The most pictures one listing holds; a set above it is cut to the earliest by capture time (ADR 0082). */
=======
	/** The most listed files one listing keeps in memory while it reads; a larger set is read again for the pictures it keeps (LISTING-001.25). */
	public const int HELD_FILES = 20_000;
	/** The most pictures one listing holds; a set above it is cut to the earliest by capture time (ADR 0078). */
>>>>>>> origin/main
	public const int PICTURES = 20_000;
	/** The most entries one folder set lists: 20,000 pictures of a RAW, a JPEG and a sidecar each (`docs/dev/plan.md` Multiple folders). */
	public const int ENTRIES = 60_000;
	/** The most listed files one listing reads before it cuts to the pictures; more would exhaust the PHP memory (LISTING-001.21). */
	public const int LISTED_FILES = 120_000;

	/** The most files one move or trash request carries, so it ends well inside a timeout (ADR 0029). */
	public const int REQUEST_FILES = 500;

	/** The most folders one *Mark all done* or *Reopen all* call carries (ADR 0060). */
	public const int REQUEST_FOLDERS = 500;
}
