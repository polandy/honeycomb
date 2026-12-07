<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

/** @var array{script: string, protectOriginals: bool} $_ */
\OCP\Util::addScript('honeycomb', $_['script']);

?>
<div id="honeycomb-orphaned-sidecars" data-protect-originals="<?php echo $_['protectOriginals'] ? 'true' : 'false'; ?>"></div>
