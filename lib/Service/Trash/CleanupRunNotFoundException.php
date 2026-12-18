<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

/** The user has no cleanup run of that key in the log (DUPLICATES-006). */
final class CleanupRunNotFoundException extends \RuntimeException {
}
