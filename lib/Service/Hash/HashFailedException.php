<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Hash;

/** A file of the library could not be read, rendered or decoded for a hash; the run skips it. */
final class HashFailedException extends \RuntimeException {
}
