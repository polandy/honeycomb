# 0089 – Patch existing sidecars in place

- Status: accepted
- Date: 2026-12-08

## Context

Every write serialized the whole sidecar in honeycomb's canonical form (ADR 0016, CORE-009) and
wrote digiKam's whole field set (ADR 0032). A flag written into a darktable sidecar therefore
turned its attributes into elements, dropped the XML declaration, and added `digiKam:ColorLabel`
and `xmp:MetadataDate`. Undo restored the values but not the bytes, so darktable, digiKam and the
Nextcloud versions all saw a rewritten file for a single click.

## Decision

- **An existing sidecar is patched as text.** `source.ts` scans the bytes `readXmp` has accepted
  and records the offsets of every element and attribute; `patch.ts` rewrites only the top-level
  properties whose value differs between the read and the merged packet. An attribute stays an
  attribute with its quote, an element stays an element with its indent. A new property is an
  attribute where the `rdf:Description` holds property attributes or no children, else an
  element after its last child. A new namespace is declared after the last declaration; a
  declaration of a removed property's namespace that nothing uses any more is dropped, so an undo
  leaves no trace. The XML declaration, `<?xpacket?>`, comments and the order of everything else
  stay, and no `xmp:MetadataDate` is written.
- **A delta writes only the fields that change.** Per sidecar the groups rating, flag, colour
  label and *Keep RAW* are written only when their value differs from what the sidecar states;
  darktable's −1 still forces rating and flag (XMP-001.24). The flag group updates only the flag
  properties the sidecar holds, and writes digiKam's three when it holds none, so digiKam reads
  every changed value first. A sidecar without properties gets the whole set.
- **The canonical form stays** for a new sidecar and is the fallback for a layout the patch does
  not handle: the RDF namespace bound to another prefix than `rdf`, a changed property stated
  twice, or no `rdf:Description`. The self-check of XMP-001.32 reads back either result.
- **No new dependency.** xmldom gives no source offsets, so the scanner is a small hand-written
  one that relies on `readXmp` having checked the text is well-formed.

## Consequences

- A flag write and its undo give the original bytes for darktable, digiKam and Lightroom
  sidecars (XMP-001.34); other tools see only the properties honeycomb changed.
- `xmp:MetadataDate` is no longer updated in an existing sidecar. digiKam and darktable compare
  file times, not this field.
- Undoing the removal of a property writes it back at the end of its Description, so the bytes
  can differ in order from the original (for example a pending `digiKam:PickLabel` 2).
- An unused declaration of a removed property's namespace is dropped even when the file had it
  before honeycomb wrote; it carries no data.
- A property element that declares its own namespace is written under a prefix of its
  `rdf:Description`, which gets the declaration, so undoing that write restores the value but not
  the bytes.
- Two writers of the sidecar text now exist; `serialize.ts` stays the one for new sidecars and
  lends `patch.ts` its value writer, so a property is spelled the same in both.
