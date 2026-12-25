# Sources and acknowledgements

The GPL-3.0-only license applies to the plugin code. The data sources retain their respective terms.

- [Chinese Union Version, Simplified Chinese](https://ebible.org/details.php?id=cmn-cu89s), marked public domain by eBible.org. [USFM archive](https://ebible.org/Scriptures/cmn-cu89s_usfm.zip). The build renders Chinese honorific forms with 上帝, converts USFM markup and footnotes, retains joined verses, and presents verse-numbered variant notes separately.
- [Treasury of Scripture Knowledge, CrossWire SWORD module 1.4](https://www.crosswire.org/ftpmirror/pub/sword/packages/rawzip/TSK.zip). The module metadata declares Public Domain. The build extracts references, corrects selected malformed ranges, maps coordinates, removes self-links and deduplicates destinations.
- [OpenBible.info Bible Cross References](https://www.openbible.info/labs/cross-references/), snapshot dated 2026-12-21. [Source archive](https://a.openbible.info/data/cross-references.zip). Licensed under [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/). The build maps references to Chinese verse numbering, expands ranges, omits votes, cross-book spans, spans over 50 verses and ambiguous 3 John 1:14 entries, and removes self-links and duplicates. Attribution does not imply endorsement.

The archives in the repository root are offline build inputs. Verify them using `shasum -a 256 -c SHA256SUMS`.
