<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders\Xmp;

/** A top-level `rdf:Description` in the text, with the namespaces in scope on it. */
final readonly class SourceDescription {
	private const string FALLBACK_UNIT = ' ';
	/** What JavaScript's `trimEnd` takes, so both writers cut at the same byte (SELFOLDERS-004.15). */
	private const string TRAILING_SPACE = '/[\t\n\v\f\r\p{Z}\x{FEFF}]+$/Du';

	/**
	 * @param array<string, string> $scope the namespace of each prefix
	 * @param string $parentMargin the white space before `rdf:RDF`
	 */
	private function __construct(
		private string $source,
		public SourceElement $element,
		public array $scope,
		private string $parentMargin,
	) {
	}

	/** @return list<self> the descriptions under `rdf:RDF`, the root or its child */
	public static function all(string $source): array {
		$rdf = SourceElement::root($source);
		$scope = $rdf->scope([]);
		foreach ($rdf->children as $child) {
			if ($child->isRdf('RDF', $child->scope($scope))) {
				$rdf = $child;
				$scope = $child->scope($scope);
				break;
			}
		}
		$all = array_map(static fn (SourceElement $element): self => new self($source, $element, $element->scope($scope), self::marginAt($source, $rdf->start)), $rdf->children);
		return array_values(array_filter($all, static fn (self $one): bool => $one->element->isRdf('Description', $one->scope)));
	}

	/** @return list<SourceAttribute|SourceElement> its properties in the namespace, attributes first */
	public function in(string $namespace): array {
		return [
			...array_filter($this->element->attributes, fn (SourceAttribute $attribute): bool => $attribute->isProperty() && ($this->scope[SourceElement::prefixOf($attribute->name)] ?? null) === $namespace),
			...array_filter($this->element->children, fn (SourceElement $child): bool => ($child->scope($this->scope)[SourceElement::prefixOf($child->name)] ?? null) === $namespace),
		];
	}

	/** Whether it holds a property as an attribute. */
	public function hasAttributes(): bool {
		return array_filter($this->element->attributes, static fn (SourceAttribute $attribute): bool => $attribute->isProperty()) !== [];
	}

	/** The indent one level adds: a child's margin past its own, else its own past its parent's. */
	public function unit(): string {
		$margin = self::marginAt($this->source, $this->element->start);
		$child = $this->element->children[0] ?? null;
		[$inner, $outer] = $child === null ? [$margin, $this->parentMargin] : [self::marginAt($this->source, $child->start), $margin];
		return strlen($inner) > strlen($outer) && str_starts_with($inner, $outer) ? substr($inner, strlen($outer)) : self::FALLBACK_UNIT;
	}

	/** Where the white space before a child starts, right after the content before it. */
	public function spaceStart(SourceElement $child): int {
		$start = $this->element->contentStart;
		return $start + strlen((string)preg_replace(self::TRAILING_SPACE, '', substr($this->source, $start, $child->start - $start)));
	}

	/** The white space between the last line break before the offset and the offset, '' when other text stands there. */
	public static function marginAt(string $source, int $offset): string {
		$before = substr($source, 0, $offset);
		$break = strrpos($before, "\n");
		$line = $break === false ? $before : substr($before, $break + 1);
		return trim($line, " \t") === '' ? $line : '';
	}
}
