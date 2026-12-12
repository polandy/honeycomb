<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

/** The user's orphaned-sidecar trash job still runs, so a second one is refused (XMP-009.25). */
final class OrphanedTrashJobRunningException extends \RuntimeException {
}
