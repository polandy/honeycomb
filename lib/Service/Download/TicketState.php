<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Download;

/** Where a download ticket stands, as the page reads it (DOWNLOAD-001.18). */
enum TicketState: string {
	case Waiting = 'waiting';
	case Started = 'started';
	case Unreadable = 'unreadable';
	case Failed = 'failed';
	case Expired = 'expired';
}
