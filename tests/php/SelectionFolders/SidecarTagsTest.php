<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\SelectionFolders;

use OCA\Honeycomb\SelectionFolders\SidecarTags;
use PHPUnit\Framework\TestCase;

/** The tags a sidecar holds, as the re-check of step 2 reads them (SELFOLDERS-005). */
final class SidecarTagsTest extends TestCase {
	private const string HEAD = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:digiKam="http://www.digikam.org/ns/1.0/" xmlns:lr="http://ns.adobe.com/lightroom/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">';
	private const string TAIL = '</rdf:Description></rdf:RDF></x:xmpmeta>';

	// spec: SELFOLDERS-005.8
	public function testTheTagsOfDigikamTagsListAndLightroomHierarchicalSubjectAreRead(): void {
		$packet = self::HEAD
			. '<digiKam:TagsList><rdf:Seq><rdf:li>Selektion/trip-a-2010</rdf:li><rdf:li> Places/Lisbon </rdf:li></rdf:Seq></digiKam:TagsList>'
			. '<lr:hierarchicalSubject><rdf:Bag><rdf:li>People|Anna</rdf:li><rdf:li>Selektion|trip-a-2010</rdf:li></rdf:Bag></lr:hierarchicalSubject>'
			. '<dc:subject><rdf:Bag><rdf:li>Flat</rdf:li></rdf:Bag></dc:subject>'
			. self::TAIL;

		$this->assertSame(['Selektion/trip-a-2010', 'Places/Lisbon', 'People/Anna'], SidecarTags::fromPacket($packet));
	}

	// spec: SELFOLDERS-005.8
	public function testOnlyTheFlatSubjectIsNoTag(): void {
		$this->assertSame([], SidecarTags::fromPacket(self::HEAD . '<dc:subject><rdf:Bag><rdf:li>Selektion/trip-a-2010</rdf:li></rdf:Bag></dc:subject>' . self::TAIL));
	}

	// spec: SELFOLDERS-005.8
	public function testAPacketThatDoesNotParseHoldsNoTag(): void {
		$this->assertSame([], SidecarTags::fromPacket(''));
		$this->assertSame([], SidecarTags::fromPacket('<x:xmpmeta><digiKam:TagsList>'));
	}
}
