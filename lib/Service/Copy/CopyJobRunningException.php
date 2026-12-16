<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Copy;

/** *Undo* was asked for a copy job that has not ended (MOVE-006.17). */
final class CopyJobRunningException extends \RuntimeException {
}
