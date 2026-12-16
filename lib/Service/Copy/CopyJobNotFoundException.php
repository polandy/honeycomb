<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Copy;

/** No copy job of the user has this id (MOVE-006.20). */
final class CopyJobNotFoundException extends \RuntimeException {
}
