<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** Why a copy of a duplicate group stays, whatever is kept; the values are the wire form of `kept` (DUPLICATES-006.27). */
enum KeptReason: string {
	/** The user may not delete one of its files, or does not reach it. */
	case NotPermitted = 'notPermitted';
	/** The trash bin is off, or its storage has none. */
	case NoTrashBin = 'noTrashBin';
	/** The trash bin's size limit or the free quota is too small for one of its files. */
	case TooLarge = 'tooLarge';
}
