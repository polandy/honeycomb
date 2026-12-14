<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders;

/** The Lightroom document ids of a photo: its own and the one it was derived from (SELFOLDERS-002.1, ADR 0105). */
final readonly class DocumentIds {
	private const string MM = 'http://ns.adobe.com/xap/1.0/mm/';
	private const string REF = 'http://ns.adobe.com/xap/1.0/sType/ResourceRef#';
	private const string RDF = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#';
	private const array OWN = ['DocumentID', 'OriginalDocumentID'];

	/**
	 * @param list<string> $own `xmpMM:DocumentID` and `xmpMM:OriginalDocumentID`
	 * @param list<string> $derived `xmpMM:DerivedFrom/stRef:documentID`
	 */
	public function __construct(
		public array $own = [],
		public array $derived = [],
	) {
	}

	/** The ids of one XMP packet, attribute or element form under any prefix; none for a packet that does not parse. */
	public static function fromPacket(string $packet): self {
		$document = new \DOMDocument();
		if ($packet === '' || trim($packet) === '' || !@$document->loadXML($packet, LIBXML_NONET | LIBXML_NOERROR | LIBXML_NOWARNING)) {
			return new self();
		}
		$xpath = new \DOMXPath($document);
		$xpath->registerNamespace('mm', self::MM);
		$xpath->registerNamespace('ref', self::REF);
		$xpath->registerNamespace('rdf', self::RDF);
		$own = [];
		foreach (self::OWN as $name) {
			$own = [...$own, ...self::values($xpath, "//rdf:Description/@mm:$name | //rdf:Description/mm:$name")];
		}
		$derived = self::values($xpath, '//mm:DerivedFrom/@ref:documentID | //mm:DerivedFrom/ref:documentID | //mm:DerivedFrom/rdf:Description/@ref:documentID');
		return new self(self::unique($own), self::unique($derived));
	}

	/** Both sets of ids together, without duplicates. */
	public function with(self $other): self {
		return new self(self::unique([...$this->own, ...$other->own]), self::unique([...$this->derived, ...$other->derived]));
	}

	/**
	 * Every id, own first.
	 * @return list<string>
	 */
	public function all(): array {
		return self::unique([...$this->own, ...$this->derived]);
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

	/**
	 * @param list<string> $values
	 * @return list<string>
	 */
	private static function unique(array $values): array {
		return array_values(array_unique($values));
	}
}
