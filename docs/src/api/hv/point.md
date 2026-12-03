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

- use `frame.construct_point(domain, pod, coords)` with ints or floats.
- `recover_point*` and `attach_frame` take an `hv.Frame`, and `frame()` returns one.

See the [changelog](https://github.com/yangzh/hv/blob/main/CHANGELOG.md) for the
release this landed in.

</div>

## Why the coordinates are kept

A Point carries its coordinates rather than folding them into the vector,
because **bind is not exactly additive on these codes** due to roundoff errors:

$$K^x \otimes K^y \neq K^{x+y}$$

The two disagree on about half the segments, because
$\mathrm{trunc}(u) + \mathrm{trunc}(v)$ can lose 1 against
$\mathrm{trunc}(u + v)$. So coordinate
arithmetic has to happen on the rationals and truncate **once**, at
materialization. A Point keeps one coordinate per axis and can do that.

## Constructing

{{#tabs global="lang"}}
{{#tab name="Python"}}
```python
d = hv.Domain("grid")
axes = [hv.Sparkle(model, d, hv.Pod("b0")), hv.Sparkle(model, d, hv.Pod("b1"))]
frame = hv.Frame(axes, hv.Sparkle(model, d, hv.Pod("origin")))
pd, pp = hv.Domain("grid"), hv.Pod("p")

p = frame.construct_point(pd, pp, [5, 9])           # integer coordinates

# A grid on step 1/2**l is just floats: each is the exact dyadic fraction.
p = frame.construct_point(pd, pp, [4100 / 4096, 1.0])

# The origin is spelled 0 on every axis.
p = frame.construct_point(pd, pp, [0, 0])

# The STORAGE shape, below.
p = frame.construct_point(pd, pp, [5, 9], keep_frame=False)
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
p.rank()        # axis count — len(coords), whether or not the frame is held
p.coords()      # [hv.Exponent, ...] in lowest terms; .fractional() gives (num, den)
p.frame()       # the hv.Frame, or None when not retained
p.is_ready()    # bool: whether the frame is held
```
{{#endtab}}
{{#endtabs}}

## The storage shape: a Point without its frame

Many Points usually share one frame, and storing a copy per record is waste.
`keep_frame=False` keeps the coordinates and drops the frame; store the frame
once with `frame.proto_bytes()`:

{{#tabs global="lang"}}
{{#tab name="Python"}}
```python
stored = frame.construct_point(pd, pp, [5, 9], keep_frame=False)
stored.is_ready()           # False
stored.rank()               # 2 — the coordinates are still there

live = stored.attach_frame(frame)   # a NEW Point; Points are immutable
live.is_ready()                     # True

stored = live.detach_frame()        # the same thing from an existing Point
```
{{#endtab}}
{{#endtabs}}

The frame still supplies the model and the axis count when `keep_frame=False`;
it is simply not retained.

<div class="callout callout-warning">
<div class="callout-title">attach_frame takes the frame on trust</div>

It cannot check what you hand it: nothing in the stored coordinates
fingerprints the axes, and attaching the **wrong** frame silently reads a
different position rather than raising. Only the axis count is verified. If
that matters, materialize and confirm with `recover_point`.

</div>

A non-ready Point's content reads as the **identity**, not the position: it is
for writing, not computing. Use `is_ready()` to tell the two apart.

## Recovering coordinates from raw offsets

Given a frame and any hypervector, the coordinates can be solved for. Three
functions, in increasing cost and tolerance:

{{#tabs global="lang"}}
{{#tab name="Python"}}
```python
# The frame's origin is RELEASED from raw before the solve, so recovery needs
# the SAME frame, origin included. domain/pod only label the returned Point.
hv.recover_point(pd, pp, frame, raw)                 # exact solve
hv.recover_point_fractional(pd, pp, frame, raw, 12)  # 1 / 2**12 grid

# Integer, tolerating up to max_bad corrupted segments. Returns the Point AND
# how many segments disagreed; max_bad=0 is exactly recover_point.
point, bad = hv.recover_point_noisy(pd, pp, frame, raw, 8)
```
{{#endtab}}
{{#endtabs}}

| | method | tolerates corruption | practical rank |
|---|---|---|---|
| `recover_point` | exact modular solve | no | any |
| `recover_point_fractional` | lattice reduction (LLL + Babai), then polish | no | 10-bit: through 16; 8-bit: through 8 |
| `recover_point_noisy` | consensus over random segment subsets (RANSAC) | yes, up to `max_bad` | tolerance falls with rank — see below |

**The fractional grid has a floor.** A power *truncates*, and reads each axis
offset signed, so $|s| \le W/2$: a coordinate delta below $2^{\text{level}+1} / W$
moves no segment at all. Inside that plateau the position is genuinely
indistinguishable from the origin — the information is not in the vector, so no
solver recovers it. At level 12 and $W = 1024$ that is a numerator delta under 8.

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
   truncate once.
3. **The frame is part of the position.** Use one frame, origin included, for
   every Point you intend to compare or recover. A different origin is a
   different vector, so two Points at identical coordinates on frames with
   different origins do not match, and `recover_point` raises rather than
   returning the wrong answer. Store the frame alongside the Points.

## See also

- [Frame 🖼️](common/frame.md) — the axes and origin, and the other reading, `encode`.
- [Utilities](common/utilities.md#similarity) — `lee_distance`, the graded read.
- [Operators](operators.md) — `power`, and what fractional exponents mean.
- [HyperPhasor 🧭](hyper_phasor.md) — the accumulator, and the other place offsets
  are read as ordinal rather than as labels.
