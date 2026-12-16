<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Domain;

use OCA\Honeycomb\Domain\HashKind;
use OCA\Honeycomb\Domain\HashPhase;
use PHPUnit\Framework\TestCase;

final class HashPhaseTest extends TestCase {
	// spec: DUPLICATES-001.7
	public function testTheContentPhaseTakesTheContentHashAndBothPicturePhasesTheVisualOne(): void {
		$this->assertSame(
			[HashKind::Content, HashKind::Visual, HashKind::Visual],
			[HashPhase::Content->kind(), HashPhase::Rendered->kind(), HashPhase::Raw->kind()],
		);
	}
}
