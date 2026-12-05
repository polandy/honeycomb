<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Safety;

/** The admin protects the originals, so no photo or RAW is trashed, deleted or moved (ADR 0079). */
final class OriginalsProtectedException extends \RuntimeException {
}
