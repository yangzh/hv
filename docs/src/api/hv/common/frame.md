# Frame 🖼️

A **frame** is a coordinate system: one hypervector per **axis**, measured from
an **origin**. It is the one object two different readings share:

- **`construct_point`** builds a [Point 📍](../point.md), the exact fractional-power
  encoding of an $n$-tuple, which can be recovered back to its coordinates.
- **`encode`** reads a vector of real inputs as one quantized phase per
  segment: a frequency encoding, for real-valued features.

Both read the same axes and add the same origin, but they are **not
compatible**. The two sections below say exactly how they differ.

<div class="callout callout-warning">
<div class="callout-title">Breaking change</div>

`hv.Frame` replaces the loose frame arguments everywhere:

- `hv.Point(domain, pod, frame, coords)`, `Point.fractional(...)` and
  `Point.from_frame_coords_float(...)` are gone. Use
  `frame.construct_point(domain, pod, coords)` for all three.
- `recover_point*`, `Point.attach_frame` and `Point.frame()` take or return an
  `hv.Frame`.

A Point's origin now belongs to its frame, not to its `(domain, pod)`, so
**Points stored before this change decode to different vectors**. See the
[changelog](https://github.com/yangzh/hv/blob/main/CHANGELOG.md) for the
release this landed in.

</div>

## Constructing

{{#tabs global="lang"}}
{{#tab name="Python"}}
```python
d = hv.Domain("grid")
axes = [hv.Sparkle(model, d, hv.Pod("x")), hv.Sparkle(model, d, hv.Pod("y"))]

frame = hv.Frame(axes)                                # origin: the identity
frame = hv.Frame(axes, hv.Sparkle(model, d, hv.Pod("origin")))

frame.axes()     # the axes, each as the type it was given
frame.origin()   # the origin, or None for the identity
frame.rank()     # the number of axes
frame.model()    # the axes' model
```
{{#endtab}}
{{#endtabs}}

The constructor checks **structure** only: at least one axis, and one model for
the axes and the origin. It never computes an axis. Whether the axes are
readable as coordinates (pairwise distinct, none the identity) is checked by
`construct_point` and the recovery functions, which need it; `encode` does not.

Frames compare by content (`==`) and serialize on their own, so one frame
shared by many Points is stored once:

{{#tabs global="lang"}}
{{#tab name="Python"}}
```python
raw = frame.proto_bytes()
assert hv.Frame.from_proto_bytes(raw) == frame
```
{{#endtab}}
{{#endtabs}}

## Two readings of one frame

An axis offset $o$ is a phase $2\pi o / W$ on a ring of $W$ steps.

| | `construct_point` | `encode` |
|---|---|---|
| returns | `Point` | `PhasorBand` |
| axis offset read as | a phase in $[0, 2\pi)$, at face value | a **frequency** in $[-\pi, \pi)$: turned half a ring, $o - W/2$ |
| per segment | $O + \sum_k \lfloor o_k c_k \rfloor$, floored per axis | $\mathrm{round}(O + \sum_k (o_k - W/2)\, x_k)$, rounded once |
| coordinates kept | yes, as exact `Exponent`s | no |
| recoverable | yes, by an exact solve | not from Python |

$O$ is the origin's offset; it is a phase in both, added once and never scaled.

**Why `encode` turns the axes.** A frequency multiplies a *real* input, and a
multiplier is not periodic: read at face value, an offset meant as $-67$ comes
back as $W - 67$, a wave about 14 times faster. Turning half a ring puts every
axis in $[-\pi, \pi)$. On a random axis the turn changes nothing about the
distribution of frequencies; it matters for a frame whose offsets were
*written* as frequency $+ W/2$.

**Why they do not agree.** The turn alone moves an encode by half a ring for
every unit of input, so at integer inputs `encode(x)` is the Point at `x` turned
by $(W/2)\sum_k x_k$: the same vector when the inputs sum to an even number, and
half a ring away when the sum is odd. At fractional inputs they also round
differently. Use one reading per frame and do not compare across them.

## `construct_point`: a Point on this frame

{{#tabs global="lang"}}
{{#tab name="Python"}}
```python
p = frame.construct_point(hv.Domain("grid"), hv.Pod("p"), [5, 9])     # integers
q = frame.construct_point(hv.Domain("grid"), hv.Pod("q"), [1.75, 4.0])  # floats
```
{{#endtab}}
{{#endtabs}}

`coords` takes **ints or floats**. A list of ints is the exact integer Point. A
float takes the exact fraction wherever one fits, so `4.0` lands where `4` does
and `1.75` is exactly $7/4$; a grid on step $1/2^l$ is just floats $a / 2^l$.
See [Point 📍](../point.md) for the rest.

## `encode`: real inputs as phases

{{#tabs global="lang"}}
{{#tab name="Python"}}
```python
band = frame.encode(hv.Domain("feature"), hv.Pod("row7"), [0.31, -2.7])  # one real value per axis
```
{{#endtab}}
{{#endtabs}}

Each segment is $\mathrm{round}(O + \sum_k (o_k - W/2)\, x_k)$: the axes are
frequencies, the inputs scale them, and the origin is a phase added once. The
result is a `PhasorBand` carrying the given domain and pod; no coordinates are kept.

**Whatever the axes carry sets the similarity.** Two encodings agree on segment
$i$ when $\sum_k (o_{k,i} - W/2)(x_k - x'_k)$ is near a whole ring, so the
distribution of the axes' frequencies decides how similarity falls off with
$x - x'$. Sparkle axes have uniform phases, so the frequencies are uniform on
$[-\pi, \pi)$. A random origin, such as `hv.PhasorBand.random(hv.d0(), hv.p0(), so)`,
keeps the encoding off the identity at $x = 0$.

## See also

- [Point 📍](../point.md): what `construct_point` returns, and how to recover it.
- [PhasorBand](../phasor_band.md): what `encode` returns, and `PhasorBand.random`.
- [Operators](../operators.md): `power`, which `construct_point` applies per axis.
