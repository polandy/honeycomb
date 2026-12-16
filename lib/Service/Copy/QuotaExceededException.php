<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Copy;

/** The photos to copy need more bytes than the target's storage has free (MOVE-006.4). */
final class QuotaExceededException extends \RuntimeException {
}
