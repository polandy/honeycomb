<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders\Xmp;

/** A value of the XMP data model with its qualifiers (ISO 16684-1). */
final readonly class XmpNode {
	public const string TEXT = 'text';
	public const string URI = 'uri';
	public const string STRUCT = 'struct';
	public const string LIST = 'array';

	/**
	 * @param self::* $kind
	 * @param string $text the text, the URI, or `Bag`, `Seq` or `Alt` of a list
	 * @param list<self> $items of a list
	 * @param array<string, self> $fields of a struct, by key
	 * @param array<string, self> $qualifiers by key
	 */
	private function __construct(
		public string $kind,
		public string $text = '',
		public array $items = [],
		public array $fields = [],
		public array $qualifiers = [],
	) {
	}

	public static function text(string $text): self {
		return new self(self::TEXT, $text);
	}

	public static function uri(string $uri): self {
		return new self(self::URI, $uri);
	}

	/** @param array<string, self> $fields */
	public static function struct(array $fields): self {
		return new self(self::STRUCT, fields: $fields);
	}

	/** @param list<self> $items */
	public static function list(string $array, array $items): self {
		return new self(self::LIST, $array, $items);
	}

	/** @param list<string> $texts */
	public static function texts(string $array, array $texts): self {
		return self::list($array, array_map(self::text(...), $texts));
	}

	/** @param array<string, self> $qualifiers */
	public function qualified(array $qualifiers): self {
		return new self($this->kind, $this->text, $this->items, $this->fields, $qualifiers);
	}

	/** Whether it is a text without qualifiers, which an attribute can hold. */
	public function isSimple(): bool {
		return $this->kind === self::TEXT && $this->qualifiers === [];
	}

	/** Whether both hold the same value and qualifiers; fields and qualifiers in any order. */
	public function equals(self $other): bool {
		if ($this->kind !== $other->kind || $this->text !== $other->text || count($this->items) !== count($other->items)) {
			return false;
		}
		foreach ($this->items as $index => $item) {
			if (!$item->equals($other->items[$index])) {
				return false;
			}
		}
		return self::sameFields($this->fields, $other->fields) && self::sameFields($this->qualifiers, $other->qualifiers);
	}

	/**
	 * @param array<string, self> $left
	 * @param array<string, self> $right
	 */
	public static function sameFields(array $left, array $right): bool {
		if (count($left) !== count($right)) {
			return false;
		}
		foreach ($left as $key => $node) {
			if (!isset($right[$key]) || !$node->equals($right[$key])) {
				return false;
			}
		}
		return true;
	}

	/** @return array<string, true> the namespaces of its qualifiers, fields and items */
	public function namespaces(): array {
		$namespaces = [];
		foreach ([...array_map(static fn (string $key, self $node): array => [$key, $node], array_keys($this->fields), $this->fields), ...array_map(static fn (string $key, self $node): array => [$key, $node], array_keys($this->qualifiers), $this->qualifiers)] as [$key, $node]) {
			$namespaces += [XmpNames::split($key)[0] => true] + $node->namespaces();
		}
		foreach ($this->items as $item) {
			$namespaces += $item->namespaces();
		}
		return $namespaces;
	}
}
