# Point 📍

A position in the space a [Frame](common/frame.md) spans. Given the frame's origin
$O$, axes $b_0 \ldots b_{n-1}$ and coordinates $c_0 \ldots c_{n-1}$:

$$\text{Point} = O \otimes b_0^{c_0} \otimes b_1^{c_1} \otimes \cdots \otimes b_{n-1}^{c_{n-1}}$$

The coordinates are **exponents**, so a Point is the fractional-power encoding of
an $n$-tuple on one shared frame. Two Points on the same frame are comparable;
the same offsets under a different frame mean a different position.

<div class="callout callout-warning">
<div class="callout-title">Breaking change</div>

Points are now built through their frame, and the origin moved from the
Point's `(domain, pod)` to the frame:

- use `frame.new_point(domain, pod, coords)` with ints or floats.
- recover with `frame.recover_point*(domain, pod, raw)`, and `frame()` returns the frame.
- A serialized Point carries its frame's fingerprint, not the frame:
  decode it with `hv.from_proto_bytes(data, frames=[frame])`.

See the [changelog](https://github.com/yangzh/hv/blob/main/CHANGELOG.md) for the
release this landed in.

</div>

## Why the coordinates are kept

A Point carries its coordinates rather than folding them into the vector,
because **bind is not exactly additive on these codes** due to roundoff errors:

$$K^x \otimes K^y \neq K^{x+y}$$

The two disagree on about half the segments, because each power rounds on
its own, and two roundings can lose a step against one. So coordinate
arithmetic has to happen on the rationals and round **once**, over the whole
sum, at materialization. A Point keeps one coordinate per axis and can do that.

## Constructing

{{#tabs global="lang"}}
{{#tab name="Python"}}
```python
d = hv.Domain("grid")
axes = [hv.Sparkle(model, d, hv.Pod("b0")), hv.Sparkle(model, d, hv.Pod("b1"))]
frame = hv.Frame(axes, hv.Sparkle(model, d, hv.Pod("origin")))
pd, pp = hv.Domain("grid"), hv.Pod("p")

p = frame.new_point(pd, pp, [5, 9])           # integer coordinates

# A grid on step 1/2**l is just floats: each is the exact dyadic fraction.
p = frame.new_point(pd, pp, [4100 / 4096, 1.0])

# The origin is spelled 0 on every axis.
p = frame.new_point(pd, pp, [0, 0])
```
{{#endtab}}
{{#endtabs}}

`coords` takes **ints or floats**. A list of ints gives exact integer powers. A
float takes the exact fraction wherever one fits, so `4.0` lands exactly where
`4` does and `1.75` is $7/4$, with the same `coords()` and the same wire form. A
float that no fraction names, such as `0.8`, stays a float and has **no recover
path**.

The frame's axes must be pairwise distinct and non-identity. **One coordinate per
axis, always**: a count that disagrees with the frame raises. There is no
padding, because filling in a forgotten axis with the origin is a silent wrong
answer rather than a convenience.

## Inspection

{{#tabs global="lang"}}
{{#tab name="Python"}}
```python
p.rank()        # axis count, len(coords)
p.coords()      # [hv.Exponent, ...] in lowest terms; .fractional() gives (num, den)
p.frame()       # the hv.Frame
```
{{#endtab}}
{{#endtabs}}

## Storage: the frame is stored once

Many Points usually share one frame, so a Point never carries it on the wire.
`proto_bytes()` writes the coordinates and the frame's **fingerprint**
(`frame.stable_hash()`, 8 bytes); store the frame once with
`frame.proto_bytes()`, and hand it back when decoding:

{{#tabs global="lang"}}
{{#tab name="Python"}}
```python
data = p.proto_bytes()                      # coordinates + frame fingerprint
back = hv.from_proto_bytes(data, frames=[frame])
hv.equal(back, p)                           # True

hv.from_proto_bytes(data, frames=[other])   # ValueError: ... not among the 1 ...
hv.from_proto_bytes(data)                   # ValueError: no frame ...
```
{{#endtab}}
{{#endtabs}}

The fingerprint is what makes this safe: a Point is never read under a frame it
was not written against. `frames=` may hold several frames, and the fingerprint
picks the right one, so a composite holding Points on different frames decodes in
one call; `hv.from_message(msg, frames=[...])` works the same way.

## Recovering coordinates from raw offsets

Given a frame and any hypervector, the coordinates can be solved for. Three
methods on the frame, in increasing cost and tolerance:

{{#tabs global="lang"}}
{{#tab name="Python"}}
```python
# The frame's origin is RELEASED from raw before the solve, so recovery needs
# the SAME frame, origin included. domain/pod only label the returned Point,
# so they come last and default to the empty hv.d0() / hv.p0().
frame.recover_point(raw)                    # exact solve
frame.recover_point(raw, pd, pp)            # the same, labelled
frame.recover_point_grid(raw, 12, pd, pp)   # 1 / 2**12 grid

# Integer, tolerating up to max_bad corrupted segments. Returns the Point AND
# how many segments disagreed; max_bad=0 is exactly recover_point.
point, bad = frame.recover_point_noisy(raw, 8, pd, pp)
```
{{#endtab}}
{{#endtabs}}

| | method | tolerates corruption | practical rank |
|---|---|---|---|
| `recover_point` | exact modular solve | no | any |
| `recover_point_grid` | lattice reduction (LLL + Babai), then polish | no | 10-bit: through 16; 8-bit: through 8 |
| `recover_point_noisy` | consensus over random segment subsets (RANSAC) | yes, up to `max_bad` | tolerance falls with rank — see below |

**The fractional grid has a floor.** A Point *rounds*, and reads each axis
offset signed, so $|s| \le W/2$: a coordinate delta below $2^{\text{level}+1} / W$
moves each phase by less than one ring step, so few segments change. Inside that
plateau the position is barely distinguishable from its neighbours, and no solver
can recover more than the vector holds. At level 12 and $W = 1024$ that is a numerator delta under 8.

**Noise tolerance costs rank.** A random subset of $n$ segments is usable only
when its pivot rows are all clean, which has probability $(1-f)^n$ — so the
corruption a solve survives shrinks as the rank grows. Measured, exact recovery
holds to roughly **59%** corrupted segments at rank 3, **39%** at rank 5 and
**20%** at rank 10.

`recover_point` cannot tolerate even one bad segment: the coordinates live in a
modular group with no notion of "close", so a single wrong offset among the ones
the solve pivots on randomizes the answer outright. A vector that is not on the
frame at all still raises, rather than passing as heavily corrupted.

> Resolving a Point is NOT a resonator network. That was measured and does not
> work here: the cleanup scores an exact-offset match, so a wrong power sits at
> chance with no slope toward the right answer. A resonator needs the score to
> degrade smoothly as it approaches the solution, and it also discards the very
> structure that makes the solve possible — FPE offsets are
> $\mathrm{trunc}(s(o) \cdot a)$, *linear* in the exponent.

## Comparing Points

A Point is the type where [Lee distance](common/utilities.md#similarity) earns
its keep. Because the offsets are fractional powers, they carry an **ordinal**
meaning: nearby positions have nearby offsets, and Lee reads that gradation
where overlap only reports agreement and collapses into noise as positions
separate.

The gradation has the same floor as recovery, though — a coordinate delta inside
the plateau reads Lee 0, because no segment moved.

**The origin does not disturb any of this.** Bind is an isometry, so binding the
same origin into both sides shifts them together: Lee and overlap between two
Points on one frame are exactly what they would be without it. What the origin
changes is comparison against the *identity*, and against a Point on a frame
with a different origin, which reads as unrelated rather than as the same
position.

## Hazards

Inherited from fractional-power encoding, and easy to trip:

1. **Keep fractional exponents at or above 1.** Below 1 the encoding
   degenerates, for an exact reason: $x < 1$ contracts every offset into
   $[0,\ x \cdot W)$, so two *different* base vectors stop being orthogonal —
   they are both crushed into the same narrow band. At the limit $K^{1/W}$
   measures as the identity outright.

   So distinct codes raised to the same small power retain spurious overlap
   (one measured pair: 18 segments at $x = 1/16$ and 8 at $x = 1/4$, against
   near-chance once $x \ge 1$ — single draws, so read the trend and not the
   counts).

   The fix is in how you encode: put a continuous value $A$ on a $2^l$ grid as
   $1 + A / 2^l$. That keeps $x$ in $[1,\ W+1)$, where cross-vector
   orthogonality is clean. **Nothing enforces this** — it is the caller's to get
   right.
2. **Bind is not additive** on fractional powers — the reason the coordinates
   are kept at all. Do arithmetic on `coords()`, build a new Point, and let it
   round once.
3. **The frame is part of the position.** Use one frame, origin included, for
   every Point you intend to compare or recover. A different origin is a
   different vector, so two Points at identical coordinates on frames with
   different origins do not match, and `recover_point` raises rather than
   returning the wrong answer. Store the frame alongside the Points.

## See also

- [Frame 🖼️](common/frame.md) — the axes and origin, and the other reading, `encode`.
- [`point.ipynb`](https://github.com/yangzh/hv/blob/main/notebook/point.ipynb) — a notebook walking through construction, exact recovery, corruption and storage.
- [Utilities](common/utilities.md#similarity) — `lee_distance`, the graded read.
- [Operators](operators.md) — `power`, and what fractional exponents mean.
- [HyperPhasor 🧭](hyper_phasor.md) — the accumulator, and the other place offsets
  are read as ordinal rather than as labels.
