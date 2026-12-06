<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Controller;

/** Stands in for Nextcloud's private `SecurityException`, aliased to its name where the server is not loaded. */
final class FakeSecurityException extends \Exception {
}
