<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Domain\Store;

/** Keeps one server-side delete-rejected run per user as its whole state, read and written whole (DELETE-005.44, ADR 0108). */
interface RejectsTrashRuns extends UserJobs {
}
