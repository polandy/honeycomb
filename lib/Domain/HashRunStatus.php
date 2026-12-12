<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain;

/** Where a server hash run of a folder stands (SERIES-011). */
enum HashRunStatus: string {
	case Pending = 'pending';
	case Running = 'running';
	case Done = 'done';
	case Failed = 'failed';
}
