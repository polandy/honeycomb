<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Sidecar;

/** The sidecars of one save together pass `SidecarLimits::MAX_REQUEST_BYTES`; nothing is written. */
final class SidecarRequestTooLargeException extends \RuntimeException {
}
