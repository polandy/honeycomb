<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

/** Keeps one orphaned-sidecar trash job per user as its whole state, read and written whole (XMP-009.25, ADR 0099). */
interface OrphanedTrashJobs extends UserJobs {
}
