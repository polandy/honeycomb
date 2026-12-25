<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Safety;

/** What the app did to one file; the values are the `action` of the audit line (FileAudit). */
enum AuditAction: string {
	case Trash = 'trash';
	case Delete = 'delete';
	case Move = 'move';
	case Replace = 'replace';
	case SidecarCreate = 'sidecar-create';
	case SidecarReplace = 'sidecar-replace';
	case SidecarTrash = 'sidecar-trash';
	case ImmichCopy = 'immich-copy';
	case Copy = 'copy';
	case Export = 'export';
}
