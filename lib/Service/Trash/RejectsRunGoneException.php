<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

/** A later part of a start names a run the user no longer has, so it is not stored (DELETE-005.53). */
final class RejectsRunGoneException extends \RuntimeException {
}
