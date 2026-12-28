<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Service\Support;

/** Another request of the user has the turn, or a newer one of the same page took this one's; the page asks again (DUPLICATES-009). */
final class TurnTakenException extends \RuntimeException {
}
