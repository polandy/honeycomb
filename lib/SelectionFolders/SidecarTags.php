<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** The hierarchical tags of one XMP packet, from `digiKam:TagsList` and `lr:hierarchicalSubject` (`docs/dev/07-tags.md`). */
final readonly class SidecarTags {
	private const string DIGIKAM = 'http://www.digikam.org/ns/1.0/';
	private const string LIGHTROOM = 'http://ns.adobe.com/lightroom/1.0/';
	private const string RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
	private const string LIGHTROOM_SEPARATOR = '|';
	private const string TAG_SEPARATOR = '/';

	/** @return list<string> each tag once, `digiKam:TagsList` first; none for a packet that does not parse */
	public static function fromPacket(string $packet): array {
		$document = new \DOMDocument();
		if ($packet === '' || trim($packet) === '' || !@$document->loadXML($packet, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING)) {
			return [];
		}
		$xpath = new \DOMXPath($document);
		$xpath->registerNamespace('digiKam', self::DIGIKAM);
		$xpath->registerNamespace('lr', self::LIGHTROOM);
		$xpath->registerNamespace('rdf', self::RDF);
		$tags = [
			...self::values($xpath, '//digiKam:TagsList//rdf:li'),
			...array_map(static fn (string $tag): string => str_replace(self::LIGHTROOM_SEPARATOR, self::TAG_SEPARATOR, $tag), self::values($xpath, '//lr:hierarchicalSubject//rdf:li')),
		];
		return array_values(array_unique($tags));
	}

	/** @return list<string> */
	private static function values(\DOMXPath $xpath, string $query): array {
		$nodes = $xpath->query($query);
		$values = [];
		/** @var \DOMNode $node */
		foreach ($nodes === false ? [] : $nodes as $node) {
			$value = trim($node->textContent);
			if ($value !== '') {
				$values[] = $value;
			}
		}
		return $values;
	}
}
