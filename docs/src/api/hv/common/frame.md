# Frame 🖼️

A **frame** is a coordinate system: one hypervector per **axis**, measured from
an **origin**. It is the one object two different readings share:

- **`new_point`** builds a [Point 📍](../point.md), the exact fractional-power
  encoding of an $n$-tuple, which can be recovered back to its coordinates.
- **`encode`** reads a vector of real inputs the same way, as a frequency
  encoding for real-valued features, and keeps every phase exact: it returns a
  [HyperPhasor 🧭](../hyper_phasor.md). **`decode`** estimates the inputs back
  from its quantized band.

They are **one sum**: `frame.new_point(domain, pod, x)` is `frame.encode(x).quantize(domain, pod)`,
the sum rounded once onto the ring. What differs is whether the phases are rounded, and how
the inputs are read back, exactly or approximately; the sections below say how.

<div class="callout callout-warning">
<div class="callout-title">Breaking change</div>

`hv.Frame` replaces the loose frame arguments everywhere:

- `hv.Point(domain, pod, frame, coords)`, `Point.fractional(...)` and
  `Point.from_frame_coords_float(...)` are gone. Use
  `frame.new_point(domain, pod, coords)` for all three.
- `hv.recover_point*` are now methods on the frame, e.g.
  `frame.recover_point(raw, domain, pod)`; `Point.frame()` returns an `hv.Frame`,
  and `hv.from_proto_bytes` / `hv.from_message` take `frames=` to decode Points.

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
frame.axis(i)    # axis i alone
frame.origin()   # the origin, or None for the identity
frame.rank()     # the number of axes
frame.model()    # the axes' model
```
{{#endtab}}
{{#endtabs}}

The constructor checks **structure** only: at least one axis, and one model for
the axes and the origin. It never computes an axis. Whether the axes are
readable as coordinates (pairwise distinct, none the identity) is checked by
`new_point`, `encode` and the recovery functions, which need it.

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

An axis offset $o$ is a phase $2\pi o / W$ on a ring of $W$ steps. Both readings
take it on the **principal branch**: the signed value $s(o)$ in $[-W/2, W/2)$,
so a phase in $[-\pi, \pi)$, symmetric about zero.

Segment $i$ of the Point at $\mathbf{x}$ holds

$$
\mathrm{round}\Big(b_i + \sum_{k} s(a_{k,i})\, x_k\Big) \bmod W,
$$

where $a_{k,i}$ is axis $k$'s offset on segment $i$ and $b_i$ is the origin's, a phase
added once and never scaled. The sum is **rounded once, at the very end**; `encode`
keeps the same sum unrounded, as the unit phasor $\exp\big(\tfrac{2\pi i}{W}(\cdot)\big)$.
At integer coordinates nothing rounds, and the Point is the origin bound with one
`power` per axis; at fractional ones it is not, since each `power` would round on its own.

| | `new_point` | `encode` |
|---|---|---|
| returns | `Point` | `HyperPhasor`, mass 1 |
| phases | rounded once onto the ring | exact, smooth in the input |
| coordinates kept | yes, as exact `Exponent`s where a fraction fits | no |
| read back exactly | integers and $1/2^l$ grids, by `frame.recover_point*` | — |
| read back approximately | — | any real input, by `decode` of `.quantize()` |

`encode(x).quantize()` has the same offsets as `new_point`'s core, except where a
phase sits within float32 of a half step: `new_point` rounds the float64 sum, so a
tie always rounds up, while the phasor's float32 decides the side.

**Why signed.** A frequency multiplies a *real* input, and a multiplier is not
periodic: read as $[0, W)$, an offset meant as $-67$ comes back as $W - 67$, a
wave about 14 times faster. Reading it signed keeps every axis in
$[-\pi, \pi)$, so the frequencies are symmetric about zero: flipping the sign of
one input does not change how similarity falls off. The one jump in the reading
sits at $W/2$, the fastest frequency, where it does the least harm.

## `new_point`: a Point on this frame

{{#tabs global="lang"}}
{{#tab name="Python"}}
```python
p = frame.new_point(hv.Domain("grid"), hv.Pod("p"), [5, 9])     # integers
q = frame.new_point(hv.Domain("grid"), hv.Pod("q"), [1.75, 4.0])  # floats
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
z = frame.encode([0.31, -2.7])  # one real value per axis
z.phasor(0)      # segment 0 as a complex number, on the unit circle
z.quantize(hv.Domain("feature"), hv.Pod("row7"))  # the band: each phase rounded once onto the ring

phi = frame.random_fourier_features([0.31, -2.7])  # sqrt(2/D) cos(theta), D floats
```
{{#endtab}}
{{#endtabs}}

Each segment is the sum above, unrounded: the axes are frequencies, the inputs scale
them, and the origin is a phase added once. The result is a `HyperPhasor` of mass 1,
one unit phasor per segment. It has no identity; `quantize(domain, pod)` names the band.
Nothing rounds, so it is smooth in the input: `frame.random_fourier_features(x)` returns it
as the real feature vector $\sqrt{2/D}\cos\theta$ (Random Fourier Features), and
`hv.hermitian_inner` compares two encodings exactly.

**Whatever the axes carry sets the similarity.** Two encodings agree on segment
$i$ when $\sum_k s(a_{k,i})(x_k - x'_k)$ is near a whole ring, so the
distribution of the axes' frequencies decides how similarity falls off with
$x - x'$. Sparkle axes have uniform phases, so the frequencies are uniform on
$[-\pi, \pi)$. A random origin, such as `hv.PhasorBand.random(hv.d0(), hv.p0(), so)`,
keeps the encoding off the identity at $x = 0$.

## Fitting a function: `regression.Regressor`

{{#tabs global="lang"}}
{{#tab name="Python"}}
```python
from kongming import regression

so = hv.SparseOperation(hv.MODEL_10BIT, 7, 21)
frame = hv.Frame(axes, hv.PhasorBand.random(hv.d0(), hv.p0(), so))  # a random origin is required

r = regression.Regressor()            # lam left at 0: the penalty is chosen for you
r.train(frame, inputs, targets)       # raw rows; standardized inside
r.predict([0.3, -0.2])

sel = r.selection
sel.lam, sel.kappa, sel.effective_degrees   # what was chosen
sel.at_low_edge, sel.at_high_edge           # whether to trust it
```
{{#endtab}}
{{#endtabs}}

`Regressor` standardizes the inputs, encodes each row with `random_fourier_features`,
and fits a linear readout: one weight per segment. The readout is ridge regression,
which minimizes the misfit plus a penalty `lam` on large weights. Too small a
penalty and the weights chase noise; too large and they miss real structure.

**Leave `lam` at 0 and `train` chooses it**, by generalized cross-validation (GCV):
a closed-form estimate of how well each candidate predicts samples it was not fitted
on, computed from the training samples alone. No validation split is held back.
Pass a positive `lam` to fix it instead.

The candidates are a grid of **kappa**, the penalty in units that do not depend on
the sample count, so one grid suits any dataset (`regression.default_kappa_grid()`, one
per decade from 1e-6 to 10, or your own with `kappa_grid=`).
`sel.effective_degrees` is how many parameters the fit really uses, typically a few
dozen out of the frame's 1024 segments: the penalty, not the frame's width, sets the
model's complexity.

**Read the edge flags before trusting the choice.** A choice at either end of the
grid means GCV wanted something the grid cannot give, and the usual cause is a
frame whose lengthscale does not suit the data, which no penalty fixes:
`at_low_edge` means the fit is close to interpolating (more samples help), and
`at_high_edge` means it can barely use the features at all. Noise-free targets also
land on the low edge, harmlessly: with no noise to smooth away, less penalty is better.

## `decode`: the inputs back from a band

{{#tabs global="lang"}}
{{#tab name="Python"}}
```python
band = frame.encode([0.3, -0.2]).quantize()
frame.decode(band)              # ≈ [0.3, -0.2], searching [-1, 1) per axis
frame.decode(band, -3.0, 3.0)   # a wider window, for inputs that need it
```
{{#endtab}}
{{#endtabs}}

`decode` inverts the band, and it is an **estimate**, not an exact solve.
The band rounds each segment once, so each phase is off by up to half a step.
Least squares over all $M$ segments then averages that noise down to about
$1/(W\sqrt{M})$, which is $W^{-1.5}$ since $M = W$:
2e-4 at 8-bit, 2.6e-5 at 10-bit, 2.8e-6 at 12-bit.
That is the resolution the offsets carry, so a wider model decodes more sharply.

**The window `[lo, hi)` is where the search looks**, and it defaults to $[-1, 1)$.
`encode` never sees the range its inputs span, so only the caller knows it.
A width of 1 lands every time through 8 axes.
A width of 4 needs restarts, and stops working near 8 axes,
because the number of candidate lobes grows as $\text{width}^{\text{axes}}$.
Pass the range the inputs actually occupy: standardized inputs, for example, often need $[-3, 3)$.

**A miss raises rather than returning a wrong answer.**
A landed solve scores 1.000 and a miss scores under 0.13, so `decode` tells the two apart and raises `HvError` on a miss:
the window was too wide, or the band is not this frame's.
The one thing the score cannot check is a near-zero input, which the origin explains on any frame;
the answer there is near the truth anyway.

## See also

- [Point 📍](../point.md): what `new_point` returns, and how to recover it.
- [HyperPhasor 🧭](../hyper_phasor.md): what `encode` returns.
- [PhasorBand](../phasor_band.md): what a Point's `core()` is, and `PhasorBand.random`.
- [Operators](../operators.md): `power`, which `new_point` applies per axis.
- [`point.ipynb`](https://github.com/yangzh/hv/blob/main/notebook/point.ipynb): both readings end to end, with recovery, the decode window and precision by model.
