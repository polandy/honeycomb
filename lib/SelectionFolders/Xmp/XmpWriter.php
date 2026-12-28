<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders\Xmp;

/** Writes a new sidecar or one property as `src/logic/xmp/serialize.ts` does. */
final readonly class XmpWriter {
	private const string INDENT = '  ';
	private const string FALLBACK_PREFIX = 'ns';
	private const array STRUCTURE_PREFIXES = ['x', 'rdf'];

	/** @param array<string, string> $prefixes the prefix of every namespace written */
	private function __construct(
		private array $prefixes,
		private string $margin,
		private string $unit,
	) {
	}

	/** The packet in honeycomb's canonical form, dated `$time`. */
	public static function packet(XmpPacket $packet, \DateTimeInterface $time): string {
		$properties = [...$packet->properties, XmpNames::METADATA_DATE => XmpNode::text($time->format('Y-m-d\TH:i:sP'))];
		$prefixes = self::prefixes(XmpNode::struct($properties), $packet->prefixes);
		$writer = new self($prefixes, '', self::INDENT);
		$declarations = array_map(static fn (string $namespace, string $prefix): array => ["xmlns:$prefix", $namespace], array_keys($prefixes), $prefixes);
		usort($declarations, static fn (array $a, array $b): int => XmpText::compare($a[0], $b[0]));
		$description = self::element('rdf:Description', [['rdf:about', ''], ...$declarations], $writer->fields($properties, 3));
		$rdf = self::element('rdf:RDF', [['xmlns:rdf', XmpNames::RDF]], "\n    $description\n  ");
		$body = self::element('x:xmpmeta', [['xmlns:x', XmpNames::X], ...($packet->toolkit === null ? [] : [['x:xmptk', $packet->toolkit]])], "\n  $rdf\n");
		return $packet->wrapper === null ? "$body\n" : "{$packet->wrapper[0]}\n$body\n{$packet->wrapper[1]}\n";
	}

	/**
	 * One property element in a file's layout: `$margin` before its lines, `$unit` per level.
	 * @param array<string, string> $prefixes the prefix of every namespace it uses
	 */
	public static function property(string $name, XmpNode $node, string $margin, string $unit, array $prefixes): string {
		return (new self($prefixes, $margin, $unit))->node($name, $node, 0);
	}

	/**
	 * The preferred prefix of a known namespace, the file's own of any other, made unique by a number.
	 * @param array<string, string> $filePrefixes
	 * @return array<string, string>
	 */
	private static function prefixes(XmpNode $properties, array $filePrefixes): array {
		$namespaces = $properties->namespaces();
		unset($namespaces[XmpNames::XML]);
		$chosen = array_intersect_key(XmpNames::PREFIXES, $namespaces);
		$taken = array_fill_keys([...self::STRUCTURE_PREFIXES, ...array_values(XmpNames::PREFIXES)], true);
		$unknown = [];
		foreach (array_keys(array_diff_key($namespaces, $chosen)) as $namespace) {
			$own = $filePrefixes[$namespace] ?? self::FALLBACK_PREFIX;
			$unknown[] = [str_starts_with(strtolower($own), 'xml') ? self::FALLBACK_PREFIX : $own, $namespace];
		}
		usort($unknown, static fn (array $a, array $b): int => XmpText::compare($a[0], $b[0]) ?: XmpText::compare($a[1], $b[1]));
		foreach ($unknown as [$wanted, $namespace]) {
			$chosen[$namespace] = self::free($wanted, $taken);
			$taken[$chosen[$namespace]] = true;
		}
		return $chosen;
	}

	/**
	 * The prefix, or it with the first number that is not taken.
	 * @param array<string, mixed> $taken by prefix
	 */
	public static function free(string $wanted, array $taken): string {
		$prefix = $wanted;
		for ($number = 1; array_key_exists($prefix, $taken); $number++) {
			$prefix = "$wanted$number";
		}
		return $prefix;
	}

	private function indent(int $depth): string {
		return "\n{$this->margin}" . str_repeat($this->unit, $depth);
	}

	/**
	 * The fields by prefix, then name, each on its own line, then the line break before the parent's end tag.
	 * @param array<string, XmpNode> $fields
	 */
	private function fields(array $fields, int $depth): ?string {
		$named = [];
		foreach ($fields as $key => $node) {
			[$namespace, $local] = XmpNames::split($key);
			$named[] = [$this->prefixes[$namespace] ?? '', $local, $node];
		}
		usort($named, static fn (array $a, array $b): int => XmpText::compare($a[0], $b[0]) ?: XmpText::compare($a[1], $b[1]));
		$text = '';
		foreach ($named as [$prefix, $local, $node]) {
			$text .= $this->indent($depth) . $this->node("$prefix:$local", $node, $depth);
		}
		return $text === '' ? null : $text . $this->indent($depth - 1);
	}

	/** A node: its language as `xml:lang`, other qualifiers in the `rdf:value` form. */
	private function node(string $name, XmpNode $node, int $depth): string {
		$qualifiers = $node->qualifiers;
		$language = $qualifiers[XmpNames::LANGUAGE] ?? null;
		$attributes = [];
		if ($language?->kind === XmpNode::TEXT) {
			$attributes[] = ['xml:lang', $language->text];
			unset($qualifiers[XmpNames::LANGUAGE]);
		}
		if ($qualifiers === []) {
			return $this->value($name, $attributes, $node, $depth);
		}
		$content = $this->indent($depth + 1) . $this->value('rdf:value', [], $node, $depth + 1) . (string)$this->fields($qualifiers, $depth + 1);
		return self::element($name, [...$attributes, ['rdf:parseType', 'Resource']], $content);
	}

	/** @param list<array{string, string}> $attributes */
	private function value(string $name, array $attributes, XmpNode $node, int $depth): string {
		if ($node->kind === XmpNode::TEXT) {
			return self::element($name, $attributes, XmpText::content($node->text));
		}
		if ($node->kind === XmpNode::URI) {
			return self::element($name, [...$attributes, ['rdf:resource', $node->text]], null);
		}
		if ($node->kind === XmpNode::STRUCT) {
			return self::element($name, [...$attributes, ['rdf:parseType', 'Resource']], $this->fields($node->fields, $depth + 1));
		}
		$items = implode('', array_map(fn (XmpNode $item): string => $this->indent($depth + 2) . $this->node('rdf:li', $item, $depth + 2), $node->items));
		$list = self::element("rdf:{$node->text}", [], $items === '' ? null : $items . $this->indent($depth + 1));
		return self::element($name, $attributes, $this->indent($depth + 1) . $list . $this->indent($depth));
	}

	/**
	 * @param list<array{string, string}> $attributes
	 * @param ?string $content null for an empty element
	 */
	private static function element(string $name, array $attributes, ?string $content): string {
		$tag = $name . implode('', array_map(static fn (array $attribute): string => " {$attribute[0]}=\"" . XmpText::attribute($attribute[1]) . '"', $attributes));
		return $content === null ? "<$tag/>" : "<$tag>$content</$name>";
	}
}
