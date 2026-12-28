<?php

// SPDX-FileCopyrightText: 2026 honeycomb contributors
// SPDX-License-Identifier: AGPL-3.0-or-later

declare(strict_types=1);

namespace OCA\Honeycomb\SelectionFolders\Xmp;

/**
 * Rewrites only the top-level properties that differ, each in the form the file gives it, as `src/logic/xmp/patch.ts` does (ADR 0089).
 * @psalm-type Edit = array{start: int, end: int, text: string}
 */
final class XmpPatch {
	private const string FALLBACK_PREFIX = 'ns';

	/** The patched text; null when the file's layout cannot be patched. */
	public static function of(string $source, XmpPacket $before, XmpPacket $after): ?string {
		$removed = [];
		foreach (array_keys($before->properties + $after->properties) as $key) {
			$old = $before->properties[$key] ?? null;
			$node = $after->properties[$key] ?? null;
			if ($old !== null && $node !== null && $old->equals($node)) {
				continue;
			}
			$edits = self::propertyEdits($source, $key, $node, $after->prefixes);
			if ($edits === null) {
				return null;
			}
			$source = self::applied($source, $edits);
			if ($node === null) {
				$removed[XmpNames::split($key)[0]] = true;
			}
		}
		foreach (array_keys($removed) as $namespace) {
			$source = self::applied($source, self::unusedDeclarations($source, $namespace));
		}
		return $source;
	}

	/**
	 * The edits that set one property, or remove it for null; null when it stands more than once or `rdf` names another namespace.
	 * @param array<string, string> $filePrefixes
	 * @return ?list<Edit>
	 */
	private static function propertyEdits(string $source, string $key, ?XmpNode $node, array $filePrefixes): ?array {
		[$namespace, $local] = XmpNames::split($key);
		$descriptions = SourceDescription::all($source);
		$found = [];
		$target = null;
		foreach ($descriptions as $description) {
			if (($description->scope['rdf'] ?? null) !== XmpNames::RDF) {
				return null;
			}
			$held = $description->in($namespace);
			$target ??= $held === [] ? null : $description;
			foreach ($held as $property) {
				if (SourceElement::localOf($property->name) === $local) {
					$found[] = [$description, $property];
				}
			}
		}
		if ($descriptions === [] || count($found) > 1) {
			return null;
		}
		if ($found === []) {
			return $node === null ? [] : self::inserted($source, $target ?? $descriptions[0], $key, $node, $filePrefixes);
		}
		[$description, $property] = $found[0];
		if ($property instanceof SourceAttribute) {
			$gone = self::edit($property->start, $property->end, '');
			return match (true) {
				$node === null => [$gone],
				$node->isSimple() => [self::edit($property->valueStart, $property->valueEnd, XmpText::attribute($node->text, $property->quote))],
				default => [...self::inserted($source, $description, $key, $node, $filePrefixes), $gone],
			};
		}
		if ($node === null) {
			return [self::edit($description->spaceStart($property), $property->end, '')];
		}
		[$name, $prefixes, $declarations] = self::prefixes($source, $description, $key, $node, $filePrefixes);
		$prefix = SourceElement::prefixOf($property->name);
		// The rewritten element drops its own declarations, so its prefix counts only as the description binds it.
		$name = $prefix !== '' && ($description->scope[$prefix] ?? null) === $namespace ? $property->name : $name;
		return [self::edit($property->start, $property->end, XmpWriter::property($name, $node, SourceDescription::marginAt($source, $property->start), $description->unit(), $prefixes)), ...$declarations];
	}

	/**
	 * The edits that add a property missing from the file: an attribute where the description has some or no children, else an element after its last child.
	 * @param array<string, string> $filePrefixes
	 * @return list<Edit>
	 */
	private static function inserted(string $source, SourceDescription $description, string $key, XmpNode $node, array $filePrefixes): array {
		[$name, $prefixes, $declarations] = self::prefixes($source, $description, $key, $node, $filePrefixes);
		$element = $description->element;
		$lastChild = $element->children[count($element->children) - 1] ?? null;
		if ($node->isSimple() && ($lastChild === null || $description->hasAttributes())) {
			$last = $element->attributes[count($element->attributes) - 1] ?? null;
			$at = $last->end ?? $element->nameEnd;
			return [...$declarations, self::edit($at, $at, self::spaceBefore($source, $last) . "$name=\"" . XmpText::attribute($node->text) . '"')];
		}
		$unit = $description->unit();
		if ($lastChild !== null) {
			$start = $description->spaceStart($lastChild);
			$text = XmpWriter::property($name, $node, SourceDescription::marginAt($source, $lastChild->start), $unit, $prefixes);
			return [...$declarations, self::edit($lastChild->end, $lastChild->end, substr($source, $start, $lastChild->start - $start) . $text)];
		}
		$margin = SourceDescription::marginAt($source, $element->start);
		$body = "\n$margin$unit" . XmpWriter::property($name, $node, "$margin$unit", $unit, $prefixes) . "\n$margin";
		return [...$declarations, $element->selfClosing
			? self::edit($element->tagClose, $element->end, ">$body</{$element->name}>")
			: self::edit($element->contentStart, $element->contentEnd, $body)];
	}

	/**
	 * The property's name, the prefix of every namespace it uses and the declarations to add to the description.
	 * @param array<string, string> $filePrefixes
	 * @return array{string, array<string, string>, list<Edit>}
	 */
	private static function prefixes(string $source, SourceDescription $description, string $key, XmpNode $node, array $filePrefixes): array {
		[$own, $local] = XmpNames::split($key);
		$element = $description->element;
		$declared = array_values(array_filter($element->attributes, static fn (SourceAttribute $attribute): bool => ($attribute->declares() ?? '') !== ''));
		$last = $declared[count($declared) - 1] ?? null;
		$at = $last->end ?? $element->nameEnd;
		$space = self::spaceBefore($source, $last ?? $element->attributes[0] ?? null);
		$taken = $description->scope;
		$bound = [];
		foreach ($taken as $prefix => $namespace) {
			if ($prefix !== '') {
				$bound[$namespace] = $prefix;
			}
		}
		$namespaces = [$own => true] + $node->namespaces();
		unset($namespaces[XmpNames::XML]);
		$chosen = [];
		$declarations = [];
		foreach (array_keys($namespaces) as $namespace) {
			if (!isset($bound[$namespace])) {
				$preferred = XmpNames::PREFIXES[$namespace] ?? $filePrefixes[$namespace] ?? self::FALLBACK_PREFIX;
				$fresh = XmpWriter::free(str_starts_with(strtolower($preferred), 'xml') ? self::FALLBACK_PREFIX : $preferred, $taken);
				$taken[$fresh] = $namespace;
				$bound[$namespace] = $fresh;
				$declarations[] = self::edit($at, $at, "{$space}xmlns:$fresh=\"" . XmpText::attribute($namespace) . '"');
			}
			$chosen[$namespace] = $bound[$namespace];
		}
		return ["{$chosen[$own]}:$local", $chosen, $declarations];
	}

	/** @return list<Edit> the edits that take off the namespace's declarations whose prefix nothing uses any more */
	private static function unusedDeclarations(string $source, string $namespace): array {
		$edits = [];
		foreach (SourceDescription::all($source) as $description) {
			foreach ($description->element->attributes as $attribute) {
				$prefix = $attribute->declares() ?? '';
				if ($prefix !== '' && $attribute->value === $namespace && !$description->element->usesPrefix($prefix)) {
					$edits[] = self::edit($attribute->start, $attribute->end, '');
				}
			}
		}
		return $edits;
	}

	/** The white space before an attribute, a single space when there is none to copy. */
	private static function spaceBefore(string $source, ?SourceAttribute $attribute): string {
		$space = $attribute === null ? '' : substr($source, $attribute->start, strspn($source, " \t\r\n", $attribute->start));
		return $space === '' ? ' ' : $space;
	}

	/** @return Edit */
	private static function edit(int $start, int $end, string $text): array {
		return ['start' => $start, 'end' => $end, 'text' => $text];
	}

	/**
	 * The text with the edits applied, last first; edits at one offset land in list order.
	 * @param list<Edit> $edits
	 */
	private static function applied(string $source, array $edits): string {
		$order = array_keys($edits);
		usort($order, static fn (int $a, int $b): int => [$edits[$b]['start'], $b] <=> [$edits[$a]['start'], $a]);
		foreach ($order as $index) {
			['start' => $start, 'end' => $end, 'text' => $text] = $edits[$index];
			$source = substr($source, 0, $start) . $text . substr($source, $end);
		}
		return $source;
	}
}
