<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** Where a server run stands (ADR 0129). */
enum RunState: string {
	case Running = 'running';
	case Paused = 'paused';
	case Stopped = 'stopped';
	case Done = 'done';
	case Failed = 'failed';
}
