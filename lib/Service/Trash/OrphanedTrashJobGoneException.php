<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Trash;

/** A later part of a start finds no job of the user for its folder, so it is not stored (XMP-009.25). */
final class OrphanedTrashJobGoneException extends \RuntimeException {
}
