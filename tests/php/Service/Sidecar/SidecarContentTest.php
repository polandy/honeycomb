<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\Tests\Service\Sidecar;

use OCA\Honeycomb\Service\Sidecar\SidecarContent;
use OCA\Honeycomb\Service\Sidecar\SidecarLimits;
use OCA\Honeycomb\Tests\Fixture;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class SidecarContentTest extends TestCase {
	private const string FIXTURES = __DIR__ . '/../../../fixtures/xmp/';
	private const string BODY = '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about=""/></rdf:RDF>';
	private const string META = '<x:xmpmeta xmlns:x="adobe:ns:meta/">' . self::BODY . '</x:xmpmeta>';

	/** @return array<string, array{string}> */
	public static function packets(): array {
		return [
			'without a wrapper' => [self::META],
			'with the xpacket wrapper and padding' => ['<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>' . self::META . str_repeat(" \n", 40) . '<?xpacket end="w"?>'],
			'with an xml declaration' => ['<?xml version="1.0" encoding="UTF-8"?>' . "\n" . self::META],
			'with a byte order mark and leading whitespace' => ["\xEF\xBB\xBF \r\n\t" . self::META],
			'with trailing whitespace' => [self::META . "\n\n"],
			'with a non-ASCII value' => [str_replace('about=""', 'about="Zürich"', self::META)],
			'with the smallest allowed length' => [str_pad('<?xml?><rdf:RDF></rdf:RDF>', SidecarLimits::MIN_BYTES - 1) . '>'],
			'with a doctype-like word in a value' => [str_replace('about=""', 'about="DOCTYPE"', self::META)],
		];
	}

	/** @return array<string, array{string}> */
	public static function notPackets(): array {
		$wrapped = '<?xpacket begin=""?>' . self::META . '<?xpacket end="w"?>';
		return [
			'empty' => [''],
			'only whitespace' => [str_repeat(" \n", 64)],
			'shorter than the minimum' => [str_pad('<?xml?><rdf:RDF></rdf:RDF>', SidecarLimits::MIN_BYTES - 2, ' ') . '>'],
			'an html page' => ['<html><head><title>502</title></head><body>' . str_repeat('Bad gateway. ', 5) . '</body></html>'],
			'cut off before the closing tag' => [substr(self::META, 0, (int)strpos(self::META, '</rdf:RDF>'))],
			'cut off after the closing tag' => [substr(self::META, 0, -3)],
			'ending in text' => [self::META . 'tail'],
			'UTF-16' => [(string)mb_convert_encoding(self::META, 'UTF-16LE', 'UTF-8')],
			'invalid UTF-8' => [str_replace('about=""', "about=\"\xFF\xFE\"", self::META)],
			'a NUL byte' => [str_replace('about=""', "about=\"\0\"", self::META)],
			'a doctype' => ['<?xml version="1.0"?><!DOCTYPE x:xmpmeta>' . self::META],
			'a lower-case doctype' => ['<?xml version="1.0"?><!doctype x:xmpmeta>' . self::META],
			'an entity' => [str_replace('<rdf:RDF', '<!eNtItY a "b"><rdf:RDF', self::META)],
			'text before the start' => ['hello ' . self::META],
			'no rdf element' => ['<x:xmpmeta xmlns:x="adobe:ns:meta/">' . str_repeat(' ', 80) . '</x:xmpmeta>'],
			'the closing tag before the opening one' => ['<x:xmpmeta></rdf:RDF><rdf:RDF ' . str_repeat(' ', 40) . '></x:xmpmeta>'],
			'a wrapper only' => ['<?xpacket begin=""?>' . str_repeat(' ', 80) . '<?xpacket end="w"?>'],
			'a wrapper with the packet cut off' => [substr($wrapped, 0, -40)],
		];
	}

	// spec: XMP-002.14
	#[DataProvider('packets')]
	public function testAcceptsAPacket(string $bytes): void {
		$this->assertTrue(SidecarContent::isPacket($bytes));
	}

	// spec: XMP-002.14
	#[DataProvider('notPackets')]
	public function testRefusesBytesThatAreNoPacket(string $bytes): void {
		$this->assertFalse(SidecarContent::isPacket($bytes));
	}

	/** @return array<string, array{string}> */
	public static function realSidecars(): array {
		$names = [
			'canonical', 'conflict', 'darktable-label-precedence', 'darktable', 'digikam-pending', 'digikam', 'lightroom-no-flag', 'lightroom',
			'prefixes-written', 'prefixes', 'unknown-fields', 'corpus/capture-one', 'corpus/darktable-history', 'corpus/lightroom-classic', 'corpus/on1', 'corpus/photo-mechanic',
		];
		return array_combine($names, array_map(static fn (string $name): array => [self::FIXTURES . $name . '.xmp'], $names));
	}

	// spec: XMP-002.14
	#[DataProvider('realSidecars')]
	public function testAcceptsEverySidecarARealToolWrote(string $file): void {
		$this->assertTrue(SidecarContent::isPacket(Fixture::read($file)));
	}

	// spec: XMP-002.14
	public function testRefusesTheFixtureWithADoctype(): void {
		$this->assertFalse(SidecarContent::isPacket(Fixture::read(self::FIXTURES . 'refused/doctype.xmp')));
	}

	/** @return array<string, array{string, bool}> the bytes and whether a broken write left them */
	public static function leftOvers(): array {
		$rdf = 'xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"';
		return [
			'whole' => [self::META, false],
			'whole with an empty RDF element' => ['<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF ' . $rdf . '/></x:xmpmeta>', false],
			'whole with another RDF prefix' => ['<?xml version="1.0"?><r:RDF xmlns:r="http://www.w3.org/1999/02/22-rdf-syntax-ns#"></r:RDF>', false],
			'whole, an empty element alone' => ['<?xml version="1.0"?><rdf:RDF ' . $rdf . '/>', false],
			'whole with a space in its end' => ['<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF ' . $rdf . '/></x:xmpmeta >', false],
			'whole after a comment with a tag' => ['<?xml version="1.0"?><!-- by <tool> --><rdf:RDF ' . $rdf . '></rdf:RDF>', false],
			'without its outer end' => [substr(self::META, 0, (int)strpos(self::META, '</x:xmpmeta>')), true],
			'within its last tag' => [substr(self::META, 0, -1), true],
			'only its first line' => ['<?xml version="1.0"?>', true],
			'another markup' => ['<html></html>', false],
		];
	}

	// spec: IMMICH-008.29, IMMICH-008.30
	#[DataProvider('leftOvers')]
	public function testOnlyAPacketWithoutItsEndIsCutShort(string $bytes, bool $cutShort): void {
		$this->assertSame($cutShort, SidecarContent::isCutShort($bytes));
	}
}
