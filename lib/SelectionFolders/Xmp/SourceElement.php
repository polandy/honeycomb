<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders\Xmp;

/** An element where it stands in the text of well-formed XML, as `src/logic/xmp/source.ts` finds it; `XmpReader` has checked the text. */
final class SourceElement {
	private const array SKIPPED = ['<!--' => '-->', '<![CDATA[' => ']]>', '<?' => '?>', '<!' => '>'];

	/** @var list<self> */
	public array $children = [];
	/** Where its content ends and where the element does. */
	public int $contentEnd;
	public int $end;

	/**
	 * @param int $tagClose where `/>` or `>` of the start tag begins
	 * @param list<SourceAttribute> $attributes
	 */
	private function __construct(
		public readonly string $name,
		public readonly int $start,
		public readonly int $nameEnd,
		public readonly int $tagClose,
		public readonly bool $selfClosing,
		public readonly int $contentStart,
		public readonly array $attributes,
	) {
		$this->contentEnd = $contentStart;
		$this->end = $contentStart;
	}

	/** The root element with every element in it. */
	public static function root(string $source): self {
		$stack = [];
		$root = null;
		$at = strpos($source, '<');
		while ($at !== false) {
			$skipped = self::skipped($source, $at);
			if ($skipped !== null) {
				$at = strpos($source, '<', $skipped);
				continue;
			}
			if (substr($source, $at, 2) === '</') {
				$element = array_pop($stack);
				$end = self::after($source, '>', $at);
				if ($element !== null) {
					$element->contentEnd = $at;
					$element->end = $end;
				}
				$at = strpos($source, '<', $end);
				continue;
			}
			$element = self::startTag($source, $at);
			$parent = $stack[count($stack) - 1] ?? null;
			if ($parent !== null) {
				$parent->children[] = $element;
			}
			$root ??= $element;
			if (!$element->selfClosing) {
				$stack[] = $element;
			}
			$at = strpos($source, '<', $element->contentStart);
		}
		return $root ?? throw new XmpRefusedException(XmpRefusedException::MALFORMED);
	}

	/** The end of the comment, CDATA section or instruction at the offset, null for a tag. */
	private static function skipped(string $source, int $at): ?int {
		foreach (self::SKIPPED as $open => $close) {
			if (substr_compare($source, $open, $at, strlen($open)) === 0) {
				return self::after($source, $close, $at);
			}
		}
		return null;
	}

	private static function after(string $source, string $close, int $at): int {
		$found = strpos($source, $close, $at);
		return $found === false ? throw new XmpRefusedException(XmpRefusedException::MALFORMED) : $found + strlen($close);
	}

	private static function startTag(string $source, int $start): self {
		$name = self::matched('~\G[^\s/>]+~', $source, $start + 1)[0];
		$nameEnd = $start + 1 + strlen($name);
		$attributes = [];
		$at = $nameEnd;
		while (preg_match('~\G\s*([^\s=/>]+)\s*=\s*(["\'])~', $source, $match, 0, $at) === 1) {
			$valueStart = $at + strlen($match[0]);
			$end = self::after($source, $match[2], $valueStart);
			$attributes[] = new SourceAttribute($match[1], substr($source, $valueStart, $end - 1 - $valueStart), $match[2], $at, $valueStart, $end - 1, $end);
			$at = $end;
		}
		$close = self::matched('~\G\s*(/?)>~', $source, $at);
		$contentStart = $at + strlen($close[0]);
		$selfClosing = ($close[1] ?? '') === '/';
		return new self($name, $start, $nameEnd, $contentStart - ($selfClosing ? 2 : 1), $selfClosing, $contentStart, $attributes);
	}

	/**
	 * @param non-empty-string $pattern
	 * @return non-empty-list<string>
	 */
	private static function matched(string $pattern, string $source, int $at): array {
		$match = [];
		if (preg_match($pattern, $source, $match, 0, $at) !== 1 || !isset($match[0])) {
			throw new XmpRefusedException(XmpRefusedException::MALFORMED);
		}
		return array_values($match);
	}

	/**
	 * The namespaces in scope on it by prefix, the default one under '', over those of its parent.
	 * @param array<string, string> $outer
	 * @return array<string, string>
	 */
	public function scope(array $outer): array {
		foreach ($this->attributes as $attribute) {
			$prefix = $attribute->declares();
			if ($prefix !== null) {
				$outer[$prefix] = html_entity_decode($attribute->value, ENT_QUOTES | ENT_XML1, 'UTF-8');
			}
		}
		return $outer;
	}

	/** Whether it is `rdf:<local>` in its scope. */
	public function isRdf(string $local, array $scope): bool {
		return self::localOf($this->name) === $local && ($scope[self::prefixOf($this->name)] ?? null) === XmpNames::RDF;
	}

	/** Whether it or anything in it names the prefix. */
	public function usesPrefix(string $prefix): bool {
		return self::prefixOf($this->name) === $prefix
			|| array_filter($this->attributes, static fn (SourceAttribute $attribute): bool => self::prefixOf($attribute->name) === $prefix) !== []
			|| array_filter($this->children, static fn (self $child): bool => $child->usesPrefix($prefix)) !== [];
	}

	/** The prefix of a qualified name, '' without one. */
	public static function prefixOf(string $name): string {
		return substr($name, 0, (int)strpos($name, ':'));
	}

	/** The local part of a qualified name. */
	public static function localOf(string $name): string {
		$colon = strpos($name, ':');
		return $colon === false ? $name : substr($name, $colon + 1);
	}
}
