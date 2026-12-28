<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders\Xmp;

/** Reads a sidecar into the XMP data model, or refuses it, as `src/logic/xmp/parse.ts` and `rdf.ts` do (ADR 0016). */
final class XmpReader {
	private const string BYTE_ORDER_MARK = "\xEF\xBB\xBF";
	private const string DECLARATION = '/^<\?xml\s[^?]*\?>/';
	private const string BEGIN = '/^\s*(<\?xpacket begin=[^?]*\?>)/';
	private const string END = '/(<\?xpacket end=[^?]*\?>)\s*$/D';
	private const int MAX_DEPTH = 64;
	private const array ROOTS = ['xmpmeta', 'xapmeta'];
	private const array LISTS = ['Bag', 'Seq', 'Alt'];
	private const array IGNORED_ATTRIBUTES = ['about', 'ID', 'nodeID'];
	private const array PROPERTY_ATTRIBUTES = ['parseType', 'resource', 'value', 'ID', 'nodeID'];

	/** @var array<string, string> */
	private array $prefixes = [];
	private bool $conflicting = false;

	private function __construct() {
	}

	/** @throws XmpRefusedException */
	public static function read(string $bytes): XmpPacket {
		$source = str_starts_with($bytes, self::BYTE_ORDER_MARK) ? substr($bytes, strlen(self::BYTE_ORDER_MARK)) : $bytes;
		if (!mb_check_encoding($source, 'UTF-8') || str_contains($source, "\0")) {
			throw new XmpRefusedException(XmpRefusedException::NOT_UTF_8);
		}
		if (stripos($source, '<!DOCTYPE') !== false) {
			throw new XmpRefusedException(XmpRefusedException::DOCTYPE);
		}
		$root = self::parsed($source);
		self::checkDepth($root, 1);
		$wrapper = preg_match(self::BEGIN, $source, $begin) === 1 && preg_match(self::END, $source, $end) === 1 ? [$begin[1], $end[1]] : null;
		return (new self())->packet($root, $wrapper);
	}

	/** The root of well-formed XML; nothing outside the text is ever loaded. */
	private static function parsed(string $source): \DOMElement {
		$document = new \DOMDocument();
		$before = libxml_use_internal_errors(true);
		libxml_clear_errors();
		// The bytes are UTF-8 whatever the declaration names.
		$text = (string)preg_replace(self::DECLARATION, '', $source);
		$loaded = $text !== '' && $document->loadXML($text, LIBXML_NONET);
		$errors = array_filter(libxml_get_errors(), static fn (\LibXMLError $error): bool => $error->level !== LIBXML_ERR_WARNING);
		libxml_clear_errors();
		libxml_use_internal_errors($before);
		$root = $document->documentElement;
		if (!$loaded || $errors !== [] || $root === null) {
			throw new XmpRefusedException(XmpRefusedException::MALFORMED);
		}
		return $root;
	}

	private static function checkDepth(\DOMElement $element, int $depth): void {
		if ($depth > self::MAX_DEPTH) {
			throw self::notXmp();
		}
		foreach (self::children($element) as $child) {
			self::checkDepth($child, $depth + 1);
		}
	}

	/** @param ?array{string, string} $wrapper */
	private function packet(\DOMElement $root, ?array $wrapper): XmpPacket {
		$rdf = self::rdf($root);
		$properties = [];
		foreach (self::children($rdf) as $description) {
			if (!self::isRdf($description, 'Description')) {
				throw self::notXmp();
			}
			$properties = $this->description($description, $properties, true);
		}
		self::noText($rdf);
		$toolkit = $root->hasAttributeNS(XmpNames::X, 'xmptk') ? $root->getAttributeNS(XmpNames::X, 'xmptk') : null;
		return new XmpPacket($properties, $this->prefixes, $this->conflicting, $wrapper, $toolkit);
	}

	private static function rdf(\DOMElement $root): \DOMElement {
		if (self::isRdf($root, 'RDF')) {
			return $root;
		}
		$children = self::children($root);
		if ($root->namespaceURI !== XmpNames::X || !in_array($root->localName, self::ROOTS, true) || count($children) !== 1 || !self::isRdf($children[0], 'RDF')) {
			throw self::notXmp();
		}
		self::noText($root);
		return $children[0];
	}

	/**
	 * The fields with those of an `rdf:Description`, from its attributes and children.
	 * @param array<string, XmpNode> $fields
	 * @return array<string, XmpNode>
	 */
	private function description(\DOMElement $description, array $fields, bool $topLevel): array {
		foreach (self::attributes($description) as $attribute) {
			$isRdf = $attribute->namespaceURI === XmpNames::RDF;
			if ($attribute->namespaceURI === XmpNames::XML || ($isRdf && in_array($attribute->localName, self::IGNORED_ATTRIBUTES, true))) {
				continue;
			}
			if ($isRdf && ($topLevel || $attribute->localName !== 'value')) {
				throw self::notXmp();
			}
			$fields = $this->inserted($fields, $attribute, XmpNode::text($attribute->value));
		}
		return $this->childFields($description, $fields, $topLevel);
	}

	/**
	 * @param array<string, XmpNode> $fields
	 * @return array<string, XmpNode>
	 */
	private function childFields(\DOMElement $parent, array $fields, bool $topLevel): array {
		foreach (self::children($parent) as $child) {
			if ($child->namespaceURI === XmpNames::RDF && ($topLevel || $child->localName !== 'value')) {
				throw self::notXmp();
			}
			$fields = $this->inserted($fields, $child, $this->property($child));
		}
		self::noText($parent);
		return $fields;
	}

	/** A property element with its `xml:lang`. */
	private function property(\DOMElement $element): XmpNode {
		$node = $this->value($element);
		return $element->hasAttributeNS(XmpNames::XML, 'lang')
			? $node->qualified([...$node->qualifiers, XmpNames::LANGUAGE => XmpNode::text($element->getAttributeNS(XmpNames::XML, 'lang'))])
			: $node;
	}

	/** The value of a property element in any of its forms. */
	private function value(\DOMElement $element): XmpNode {
		$fieldAttributes = [];
		foreach (self::attributes($element) as $attribute) {
			$isRdf = $attribute->namespaceURI === XmpNames::RDF;
			if ($isRdf && !in_array($attribute->localName, self::PROPERTY_ATTRIBUTES, true)) {
				throw self::notXmp();
			}
			if ($attribute->namespaceURI !== XmpNames::XML && (!$isRdf || $attribute->localName === 'value')) {
				$fieldAttributes[] = $attribute;
			}
		}
		if ($element->hasAttributeNS(XmpNames::RDF, 'parseType')) {
			if ($element->getAttributeNS(XmpNames::RDF, 'parseType') !== 'Resource' || $fieldAttributes !== []) {
				throw self::notXmp();
			}
			return self::resource($this->childFields($element, [], false));
		}
		$fields = [];
		foreach ($fieldAttributes as $attribute) {
			$fields = $this->inserted($fields, $attribute, XmpNode::text($attribute->value));
		}
		$children = self::children($element);
		$hasUri = $element->hasAttributeNS(XmpNames::RDF, 'resource');
		if ($hasUri || $fields !== []) {
			if ($children !== []) {
				throw self::notXmp();
			}
			self::noText($element);
			return $hasUri ? XmpNode::uri($element->getAttributeNS(XmpNames::RDF, 'resource'))->qualified($fields) : self::resource($fields);
		}
		if ($children === []) {
			return XmpNode::text(self::ownText($element));
		}
		if (count($children) > 1) {
			throw self::notXmp();
		}
		self::noText($element);
		return $this->nested($children[0]);
	}

	/** A nested `rdf:Description` or a list. */
	private function nested(\DOMElement $child): XmpNode {
		if (self::isRdf($child, 'Description')) {
			return self::resource($this->description($child, [], false));
		}
		if ($child->namespaceURI !== XmpNames::RDF || !in_array($child->localName, self::LISTS, true)) {
			throw self::notXmp();
		}
		$items = [];
		foreach (self::children($child) as $item) {
			if (!self::isRdf($item, 'li')) {
				throw self::notXmp();
			}
			$items[] = $this->property($item);
		}
		self::noText($child);
		return XmpNode::list($child->localName, $items);
	}

	/**
	 * The fields with one more; of two different values the first stays and the packet conflicts.
	 * @param array<string, XmpNode> $fields
	 * @return array<string, XmpNode>
	 */
	private function inserted(array $fields, \DOMElement|\DOMAttr $name, XmpNode $node): array {
		$namespace = $name->namespaceURI ?? '';
		if ($namespace === '') {
			throw self::notXmp();
		}
		if ($name->prefix !== '') {
			$this->prefixes += [$namespace => $name->prefix];
		}
		$key = XmpNames::key($namespace, $name->localName);
		if (isset($fields[$key])) {
			$this->conflicting = $this->conflicting || !$fields[$key]->equals($node);
			return $fields;
		}
		return [...$fields, $key => $node];
	}

	/**
	 * A struct, or its `rdf:value` with the other fields as qualifiers.
	 * @param array<string, XmpNode> $fields
	 */
	private static function resource(array $fields): XmpNode {
		$value = $fields[XmpNames::RDF_VALUE] ?? null;
		unset($fields[XmpNames::RDF_VALUE]);
		return $value === null ? XmpNode::struct($fields) : $value->qualified([...$value->qualifiers, ...$fields]);
	}

	/** @return list<\DOMAttr> the attributes that declare no namespace */
	private static function attributes(\DOMElement $element): array {
		return array_values(array_filter(iterator_to_array($element->attributes, false), static fn (mixed $attribute): bool => $attribute instanceof \DOMAttr));
	}

	/** @return list<\DOMElement> */
	private static function children(\DOMElement $element): array {
		return array_values(array_filter(iterator_to_array($element->childNodes, false), static fn (mixed $node): bool => $node instanceof \DOMElement));
	}

	private static function ownText(\DOMElement $element): string {
		return implode('', array_map(static fn (mixed $node): string => $node instanceof \DOMText ? $node->data : '', iterator_to_array($element->childNodes, false)));
	}

	private static function isRdf(\DOMElement $element, string $local): bool {
		return $element->namespaceURI === XmpNames::RDF && $element->localName === $local;
	}

	private static function noText(\DOMElement $element): void {
		if (XmpText::trim(self::ownText($element)) !== '') {
			throw self::notXmp();
		}
	}

	private static function notXmp(): XmpRefusedException {
		return new XmpRefusedException(XmpRefusedException::NOT_XMP);
	}
}
