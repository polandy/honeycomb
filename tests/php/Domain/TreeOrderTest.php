<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\TreeOrder;
use PHPUnit\Framework\TestCase;

final class TreeOrderTest extends TestCase {
	// spec: SEARCH-004.2
	public function testSortsDepthFirstByNaturalNameAsTheFolderTree(): void {
		$paths = ['/Photos/b', '/Photos/A B', '/Photos/A/Z', '/Photos/2/x', '/Photos/10', '/Photos', '/Photos/B', '/Photos/A', '/Photos/2'];

		usort($paths, TreeOrder::compare(...));

		$this->assertSame(['/Photos', '/Photos/2', '/Photos/2/x', '/Photos/10', '/Photos/A', '/Photos/A/Z', '/Photos/A B', '/Photos/B', '/Photos/b'], $paths);
	}

	public function testTheRootComesFirstAndEqualPathsAreEqual(): void {
		$this->assertLessThan(0, TreeOrder::compare('/', '/A'));
		$this->assertGreaterThan(0, TreeOrder::compare('/A', '/'));
		$this->assertSame(0, TreeOrder::compare('/A/b', '/A/b'));
	}
}
