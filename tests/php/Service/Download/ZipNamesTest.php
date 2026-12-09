<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Download;

use OCA\Honeycomb\Service\Download\ZipNames;
use PHPUnit\Framework\TestCase;

final class ZipNamesTest extends TestCase {
	// spec: DOWNLOAD-001.3
	public function testATakenNameGetsANumberForTheWholePicture(): void {
		$this->assertSame(
			[['IMG_1.JPG', 'IMG_1.NEF'], ['img_1 (2).jpg']],
			ZipNames::unique([['IMG_1.JPG', 'IMG_1.NEF'], ['img_1.jpg']]),
		);
	}

	// spec: DOWNLOAD-001.3
	public function testCountsOnPastANumberTakenByAnEarlierPicture(): void {
		$this->assertSame(
			[['a.jpg'], ['a (2).jpg'], ['A (3).JPG', 'a (3).nef'], ['a (4).jpg']],
			ZipNames::unique([['a.jpg'], ['a.jpg'], ['A.JPG', 'a.nef'], ['a.jpg']]),
		);
	}

	public function testASidecarOfTheRawKeepsThePairsStem(): void {
		$this->assertSame(
			[['IMG_1.NEF', 'IMG_1.NEF.xmp'], ['IMG_1 (2).NEF', 'IMG_1 (2).NEF.xmp', 'IMG_1 (2).xmp']],
			ZipNames::unique([['IMG_1.NEF', 'IMG_1.NEF.xmp'], ['IMG_1.NEF', 'IMG_1.NEF.xmp', 'IMG_1.xmp']]),
		);
	}

	public function testANameWithoutAnExtensionOrWithALeadingDotTakesTheNumberAtItsEnd(): void {
		$this->assertSame([['raw'], ['raw (2)'], ['.jpg'], ['.jpg (2)']], ZipNames::unique([['raw'], ['raw'], ['.jpg'], ['.jpg']]));
	}

	public function testTwoNamesOfOnePictureThatDifferOnlyInCaseAreParted(): void {
		$this->assertSame([['IMG.jpg', 'IMG (2).JPG']], ZipNames::unique([['IMG.jpg', 'IMG.JPG']]));
	}

	public function testNoPicturesHaveNoNames(): void {
		$this->assertSame([], ZipNames::unique([]));
	}
}
