# HyperBinary Types

All vector types conform to a common `HyperBinary` interface, kept at **feature parity** across the underlying engines.

{{#tabs global="lang"}}
{{#tab name="Python"}}
Python doesn't have the concept of interface/trait, but all `HyperBinary` derived types share a common set of methods.

```python
v.model()        # Model enum
v.width()
v.cardinality()
v.stable_hash()  # unique hash for this vector
v.seed128()
v.exponent()     # hv.Exponent, in lowest terms; .fractional() gives (num, den)
v.hint()         # HINT_* constant — the type this vector serializes as
hv.render_svg(v)        # SVG: each segment's ON bit, on the binary grid
hv.render_phasor_svg(v) # SVG: each segment as a phasor clock
```
{{#endtab}}
{{#endtabs}}

## Visualizing a vector

Three renderers return an SVG document as a string, ready for `IPython.display.SVG` in a notebook
or for writing to a `.svg` file:

- **`hv.SVGRenderer().render(v)`** draws the binary view: each segment's ON bit at its offset, on a grid of
  segment groups. `hv.render_svg(v)` is the same.
- **`hv.PhasorSVGRenderer(palette=None, legend=False).render(v)`** draws the phasor view: one clock
  per segment, its hand at the segment's phase on the principal branch $[-\pi, \pi)$, from the
  positive $x$ axis counterclockwise, with the wedge it sweeps shaded. Phases are drawn at $256$
  levels whatever the model. The `palette`'s colours split $[-\pi, \pi)$ into equal sectors, counted
  from $-\pi$, and a wedge takes its hand's sector: two colours read the sign, more read the phase.
  The default is Okabe & Ito's eight colours, distinct for colour-blind viewers too. With `legend`,
  each colour's phase range is listed below the clocks, two per line.
  `hv.render_phasor_svg(v)` is the default, `hv.PhasorSVGRenderer().render(v)`.
- **`hv.SVGOverlapRenderer(palette=None).render(a, b, ...)`** overlays several vectors on the binary
  grid, each in its own colour, and marks every segment where two or more share an offset. The
  `palette` colours those marks by depth: `palette[0]` for 2-way, `palette[1]` for 3-way, and the
  last colour for anything deeper; the default is a grey scale from light to black.
  `hv.render_svg_overlap(a, b, ...)` is the same with the default palette.

The same random 8-bit `Sparkle` in both views:

<figure>
  <img src="images/sparkle_binary.png" width="320" alt="A random 8-bit Sparkle drawn by render_svg: one red dot per segment, at its ON bit's offset">
  <figcaption><strong>Fig. 1</strong>: <code>hv.render_svg(v)</code>, one dot per segment at its ON bit's offset</figcaption>
</figure>

<figure>
  <img src="../../concepts/images/sparkle_phasors.png" width="320" alt="The same Sparkle drawn by render_phasor_svg: one clock per segment, at its phase">
  <figcaption><strong>Fig. 2</strong>: <code>hv.render_phasor_svg(v)</code>, one clock per segment at its phase</figcaption>
</figure>

{{#tabs global="lang"}}
{{#tab name="Python"}}
```python
from IPython.display import SVG

SVG(hv.render_phasor_svg(v))                       # the default palette, no legend
SVG(hv.PhasorSVGRenderer(legend=True).render(v))     # the default palette, with its phase ranges
SVG(hv.PhasorSVGRenderer(["#0072B2", "#D55E00"]).render(v))  # just the sign: [-pi, 0) blue, [0, pi) vermillion
```
{{#endtab}}
{{#endtabs}}

See [Hypervectors](../../concepts/hypervectors.md) for the phasor view itself.

## `hint()`: the type on the wire

`hint()` reports which concrete type a vector serializes as, as one of the
`hv.HINT_*` constants:

| Constant | Type |
|----------|------|
| `HINT_PHASOR_BAND` | [PhasorBand 🍡](phasor_band.md) |
| `HINT_SPARKLE` | [Sparkle ✨](sparkle.md) |
| `HINT_LEARNER` | [Learner 💫](learner.md) |
| `HINT_SET` | [Set 🫧](set.md) |
| `HINT_SEQUENCE` | [Sequence 📿](sequence.md) |
| `HINT_OCTOPUS` | [Octopus 🐙](octopus.md) |
| `HINT_KNOT` | [Knot 🪢](knot.md) |
| `HINT_PARCEL` | [Parcel 🎁](parcel.md) |
| `HINT_DART` | [Dart 🎯](dart.md) |
| `HINT_POINT` | [Point 📍](point.md) |
| `HINT_CYCLONE` | [Cyclone 🌀](cyclone.md) |

It is the tag `hv.from_message` dispatches on, so it also names the type a
round-trip gives back — which is why it reads the wire form rather than the
Python class:

```python
s = hv.Set(seed, a, b)
s.hint()                       # HINT_SET
hv.from_message(hv.to_message(s)).hint() == s.hint()   # True

s.power(0).hint()              # HINT_PHASOR_BAND — see below
```

<div class="callout callout-note">
<div class="callout-title">Note</div>

An identity vector has one canonical wire form, `PhasorBand` with no
offsets, whatever type produced it. So `hint()` reports
`HINT_PHASOR_BAND` for any identity — matching what serialization
actually writes, and what a round-trip hands back.

`Learner` is the exception: an age-0 Learner still serializes its own payload,
because the RNG state has to survive. It reports `HINT_LEARNER` at every age.
</div>

## Lazy materialization

Every type except `PhasorBand` is defined by a **recipe** — much more compact than raw offsets.

The raw offsets will be computed and cached on first usage by APIs such as 
`core()`, `stable_hash()`, overlap and similarity, serialization of `PhasorBand`, etc. Other API calls, such as `model()`, `domain()`, `pod()`, `exponent()`, never materialize anything.

This is invisible to callers: the vector holds the same semantic content whenever you ask, but it means constructing vectors you never observe is nearly free, which is the typical and common use case for hypervectors.

`compact()` releases the cached content again, recursively through members. The recipe is retained, so the next observation recomputes exactly the same bits.

`core()` is the explicit crossing from recipe to bits: it computes the offsets
with any exponent folded in, and hands back a `PhasorBand` reporting
`exponent() == (1, 1)`. That holds for every type. See
[PhasorBand](phasor_band.md#chained-powers-are-exact).

## The tale of two equalities

Two levels are available, differing only in how hard they work:

- **`equal_lazy`** compares recipes (and already-known content hashes), so it
  never materializes anything. It is conservative: a `True` answer is always
  correct, while a `False` answer may mean "not provable this cheaply" — two
  vectors of different concrete types, for example, or a coincidence that only
  the actual offsets would reveal.
- **`equal`** starts with the
  lazy check and falls back to comparing content hashes, materializing if it
  must. Use it when the answer must be exact.

## Concrete Types

| Type | Description |
|------|-------------|
| [PhasorBand 🍡](phasor_band.md) | Foundational vector — packed per-segment offsets |
| [Sparkle ✨](sparkle.md) | Seeded, deterministic hypervector |
| [Learner 💫](learner.md) | Online Hebbian learning |
| [Set 🫧](set.md) | Unordered collection |
| [Sequence 📿](sequence.md) | Ordered collection with positional encoding |
| [Octopus 🐙](octopus.md) | Key-value composite |
| [Knot 🪢](knot.md) | Results from bind operator |
| [Parcel 🎁](parcel.md) | Results from bundle operator |
| [Dart 🎯](dart.md) | Directed pair (tail → head) |
