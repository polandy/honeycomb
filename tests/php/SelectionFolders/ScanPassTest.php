<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\ScanPass;
use PHPUnit\Framework\TestCase;

/** The pass and level a scan keeps in its pass column (ADR 0113). */
final class ScanPassTest extends TestCase {
	// spec: SELFOLDERS-002.25
	public function testAStoredPassKeepsItsLevel(): void {
		foreach (['copies' => ['copies', 1], 'library:1' => ['library', 1], 'library:12' => ['library', 12], 'match:2' => ['match', 2], 'done' => ['done', 0]] as $stored => $expected) {
			$at = ScanPass::parse($stored);
			$this->assertSame($expected, [$at->pass, $at->level], $stored);
			$this->assertSame($stored, $at->stored());
		}
	}

	// spec: SELFOLDERS-002.25
	public function testAPassStoredBeforeTheLevelsResumesAtTheCopies(): void {
		foreach (['library', 'match'] as $stored) {
			$at = ScanPass::parse($stored);
			$this->assertSame(['copies', 1], [$at->pass, $at->level], $stored);
		}
	}
}
