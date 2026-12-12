<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** Whether a duplicate group has a clear keeper, needs a look (*Check this one*) or a choice (*Needs a decision*) (DUPLICATES-002). */
enum DuplicateStatus: string {
	case Clear = 'clear';
	case Check = 'check';
	case Decide = 'decide';
}
