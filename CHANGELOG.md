# Changelog

All notable changes to `kongming-rs-hv` are documented here.
Only the latest 10 releases are shown.

## v14.0.0 (2026-12-09)

### Breaking changes

- **`stable_hash()` changed above 8-bit: it now hashes the offsets as held in memory.**
  Memory keeps one offset per segment, a byte at 8-bit and a little-endian
  `uint16` above; the wire keeps them bit-packed. At 8-bit the two are the same
  bytes, so 8-bit hashes and payloads are unchanged. Above 8-bit every hash
  moves. PERSISTED-DATA BREAK: a v13.0.0 payload above 8-bit that stores offsets
  (a `PhasorBand`, a `Learner` that has outgrown its list of observations, or a
  composite holding either) fails its hash check on load; rebuild it from its
  source. One that stores only its recipe, such as a `Sparkle` or a `Set` of them,
  still loads.

- **`Frame.stable_hash()` changed: a missing origin now hashes as the identity.**
  The origin's hash, or the identity's, always follows the axes', with no tag
  byte, so every frame's hash moves, with or without an origin. PERSISTED-DATA
  BREAK: a Point serialized by v13.0.0, at any width, carries the old frame hash
  and no longer finds its frame on load; rebuild it from its coordinates.

- **`hv.offsets_total_byte(model)` is split in two.** `hv.packed_offsets_size(model)`
  is the same number, the bytes one vector's offsets take on the wire;
  `hv.unpacked_offsets_size(model)` is the bytes they take in memory.

- **`Exponent.is_rational()` is removed.** It was always `not e.is_float()`;
  ask `is_float()` instead.

- **Vectors no longer render themselves; renderers do.** `v.render_svg()` and
  `v.render_phasor_svg(palette)` are removed. `hv.SVGRenderer().render(v)` draws
  the binary view and `hv.PhasorSVGRenderer(palette=None, legend=False).render(v)`
  the phasor clocks, where `legend=True` lists each colour's phase range below
  them, two per line. `hv.render_svg(v)` and `hv.render_phasor_svg(v)` are the
  default renders. `hv.render_svg_overlap(*vectors)` drops its `palette=`
  keyword; `hv.SVGOverlapRenderer(palette).render(*vectors)` takes it.

- **`kongming.regression` no longer ships in the wheel.** The module (`vfa` in
  v12.0.0) is not public yet and returns when it is; `from kongming import
  regression` now fails.

- **A `HyperPhasor` has no domain or pod.** `hv.HyperPhasor(model)`,
  `HyperPhasor.from_quantized(q)`, `frame.encode(x)` and
  `hv.hyper_phasor_from_np(model, array, mass=0.0)` drop the pair, and `domain()`,
  `pod()` and `seed128()` are removed. `quantize(domain=None, pod=None)` names the
  band it exports, empty by default. `HyperPhasorProto` reserves the old fields 2
  and 3: an older message still loads, its identity ignored.

- **`Frame.encode(x)` returns the unrounded `HyperPhasor`; `new_point` rounds.**
  `encode` now gives one unit phasor per segment at its exact phase, mass 1,
  instead of the Point; `frame.new_point(domain, pod, x)` is the Point, its
  core that same sum rounded once. `encode(x).quantize()` matches it except at
  a phase within float32 of a half step. `HyperPhasor.phasor(seg)` returns a
  segment's complex value.

### New features

- **`hv.code_to_np(v)` is zero-copy for every immutable hypervector.** The array
  is a read-only view of the vector's own storage, which it keeps alive, even
  across `compact()`; writing to it raises. A `Learner` still exports a snapshot,
  since it changes as it bundles. `np.asarray(v)` still does not convert a
  hypervector: `code_to_np` is the one explicit way to its offsets.

- **Faster above 8-bit.** With whole lanes in memory, `overlap` is 5-8x faster
  at 10/12/14-bit, an integer `power` 2-4x, `bind` 1.3-1.6x and the numpy export
  (`codes_to_np`) 4-7x, measured per call from Python. Serialization pays for
  it: a proto round trip converts the offsets both ways and is up to 3x slower.

- **`frame.random_fourier_features(x)`: the frame's encoding as real features.** It is
  `encode(x)` read as √(2/D)·cos(Ωx + b), D floats whose dot product estimates the
  frame's kernel, and `frame.random_fourier_features_jacobian(x)` gives each feature's
  derivative with respect to each input.

- **Type stubs for `hv`, `memory` and `proto_label`: editors and type
  checkers now see the API.** The wheel ships `.pyi` stubs and `py.typed`, generated from the
  Rust bindings, so `from kongming import hv, memory` gets completion,
  signature help and hover docs, and mypy or pyright flag a wrong argument type, a
  swapped argument or a misspelled method before the code runs. The `MODEL_*`,
  `PREWIRED_*`, `HINT_*` and `DOMAIN_PREFIX_*` constants type as their enums. A
  value whose kind only the data decides (`Chunk.code`, `from_proto_bytes`, a
  composite's members) types as `Any`, so using the kind you know needs no
  `isinstance`. `to_message` returns the proto class the argument decides
  (`HyperPhasorProto` for a `HyperPhasor`), and `global_env` a `GlobalEnv`. `lisp`
  is not stubbed yet and types as `Any`. Every class in these
  three modules now reports `__module__` as `"kongming_rs.<module>"` instead of
  `"builtins"`.

### Fixes

- **A serialized `PhasorBand` with truncated offsets raises `ValueError`** on load,
  where it used to raise `PanicException`, which `except Exception` does not catch.

## v13.0.0 (2026-12-03)

### Breaking changes

- **A non-integer power reads each offset on the principal branch, as a signed
  phase in `[-π, π)`.** Every offset used to be scaled at face value in
  `[0, 2π)`, so the phases a power scaled all sat on one side of zero. Now
  `x.power(e)` scales `s(o)`, the offset read in `[-W/2, W/2)`, and truncates
  toward zero. The frequencies are symmetric about zero, so a frame's kernel no
  longer depends on the sign convention of any one input; the one jump in the
  reading sits at `W/2`, the fastest frequency.

- **`hv.Frame` holds a Point's axes and its origin, and every Point is built
  through one.** `Frame(axes, origin=None)` is the coordinate system:
  `frame.new_point(domain, pod, coords)` takes ints or floats and replaces
  `hv.Point(...)`, `Point.fractional(...)` and `Point.from_frame_coords_float(...)`;
  a grid point on step `1/2**l` is the float `a / 2**l`. The free functions
  `hv.recover_point*` are now methods on the frame:
  `frame.recover_point(raw, domain=None, pod=None)`,
  `frame.recover_point_noisy(raw, max_bad, ...)` and
  `frame.recover_point_grid(raw, level, ...)`, which replaces
  `recover_point_fractional`. `domain` and `pod` only label the recovered Point,
  so they come last and default to the empty `hv.d0()` / `hv.p0()`.
  `Point.frame()` returns the frame.

  A Point is now measured from its frame's ORIGIN rather than from a Sparkle of its
  own (domain, pod), which no longer enters the content. PERSISTED-DATA BREAK: a
  Point stored by v12 loads against an identity origin and reads as a different
  vector.

- **A Point rounds once, at the very end, and `frame.encode` returns that Point.**
  Segment `i` of the Point at `x` is `round(origin_i + sum_k s(axis_k,i) * x_k) mod W`:
  the whole sum, rounded once, where each axis's power used to truncate on its own.
  `frame.encode(x, domain=None, pod=None)` is now the same reading and returns the
  Point (`point.core()` is the band it used to return); `domain` and `pod` come
  after the input and default to the empty `hv.d0()` / `hv.p0()`, as for
  `recover_point*`. `frame.decode` takes any hypervector. Integer Points are
  unchanged. A fractional Point is no longer the bind of per-axis powers, and
  `frame.recover_point_grid` recovers it more reliably: the error it undoes is half
  a step, not one step per axis. PERSISTED-DATA BREAK: a Point stored with
  fractional coordinates reads as a different vector.

- **A serialized Point carries its frame's fingerprint, not the frame.**
  `point.proto_bytes()` writes the coordinates and `frame.stable_hash()`; decode
  with `hv.from_proto_bytes(data, frames=[frame])` (or `hv.from_message(msg,
  frames=...)`), which finds the frame by fingerprint and refuses a Point whose
  frame is missing. Points nested in composites decode the same way.
  `keep_frame`, `Point.is_ready()`, `attach_frame()` and `detach_frame()` are gone:
  a Point always holds its frame.

- **`Point.origin()` is gone;** the origin belongs to the frame, so read it as
  `point.frame().origin()`.

- **`Point.from_proto_bytes(data, frame)` is gone;** decode a Point like any other
  hypervector, with `hv.from_proto_bytes(data, frames=[frame])`.

- **`hv.jaccard_index` is renamed `hv.jaccard_similarity`,** matching the Go and
  Rust names. There is no alias.

- **`hv.alignment(x, y)` is gone.**

- **`HyperPhasor.merge()` is gone.**

- **`HyperPhasor.from_quantized(domain, pod, q)` takes the accumulator's
  (domain, pod)** rather than copying the vector's.

- **`HyperPhasor.angle(seg)` returns `[-π, π)`,** the principal branch, rather
  than `[0, 2π)`.

### New features

- **`render_phasor_svg(palette=None)` draws a hypervector as phasor clocks,** one
  per segment: the hand is the segment's phase on `[-π, π)`, from the positive x
  axis counterclockwise, and the wedge it sweeps is shaded. The palette's colours
  split `[-π, π)` evenly; the default is Okabe & Ito's eight. `render_svg` is unchanged.

- **Spatial Semantic Pointers as frames: `hv.random_ssp` and `hv.hexagonal_ssp`.**
  Each returns an `hv.Frame` whose `encode` is an SSP, from Furlong et al., Nature
  Communications 17:10055 (2026). `random_ssp(model, so, rank)` draws every phase
  uniformly, for a product-of-sincs kernel;
  `hexagonal_ssp(model, so, rank, scale_min=None, scale_max=None)` stacks a regular
  simplex over scales and rotations, for a grid-cell kernel with one central peak.
  Both carry a random bias as the origin: it leaves the kernel alone, and lets a
  readout of real parts fit odd functions.

- **`hv.Frame.stable_hash()` fingerprints a frame** by content, the value a
  serialized Point carries.

- **`hv.Frame.decode(band, lo=-1.0, hi=1.0)` inverts `encode`,** returning one
  estimate per axis to about `1/(W*sqrt(M))` (2.6e-5 at 10-bit). The window
  `[lo, hi)` is where the search looks; pass the range the inputs actually span.
  A miss raises rather than returning a wrong answer.

- **`hv.PhasorBand.random(domain, pod, so)` draws a random band,** the usual origin for a frame.

## v12.0.0 (2026-11-24)

### Breaking changes

- **`kongming-rs-hv` now requires `protobuf>=6.33.0`, where it required
  `>=5.29.3`.** Every generated `_pb2.py` carries a runtime version gate, and the
  codegen plugin's version IS the floor that gate enforces. Nothing else about the
  generated code depends on it: across the move, each module differs only in its
  header comment and the gate's four arguments, and every serialized descriptor
  comes out byte-identical.

- **`SparseSegmented` is now `PhasorBand`, and every `Phaser` spelling becomes
  `Phasor`.** v11 retired the `Phasers` type on the grounds that every
  hypervector already IS a vector of phasors — an offset per segment is an angle
  on the model's ring. The type names now say so. `HyperPhasor` holds that band
  at full complex precision; `PhasorBand` holds the same band with every phasor
  snapped to the ring, which is exactly what `quantize()` returns.

  RENAMED. `hv.SparseSegmented` → `hv.PhasorBand`, `hv.HyperPhaser` →
  `hv.HyperPhasor`, `hyper_phaser_from_np`/`_to_np` → `hyper_phasor_from_np`/
  `_to_np`, `HyperPhaserProto` → `HyperPhasorProto` with its repeated `Phaser
  phasers` now `Phasor phasors`, and the `SPARSE_SEGMENTED` hint is
  `PHASOR_BAND`. The element struct, `phasor_table` and `quantizePhase` already
  used this spelling and are untouched.

  THE WIRE IS UNCHANGED. The hint keeps enum number 1, the phasor field keeps
  tag 4, and no layout moves, so every persisted substrate and stored payload
  loads as before. Only generated NAMES move: a source break, not a format one.

  The retired `PHASERS` hint keeps its historical spelling where the source
  records it — `reserved 11` still reads "Was PHASERS".

- **`exponent()` returns an `hv.Exponent`, not a `(numerator, denominator)`
  pair, and `Point.coords()` returns a list of them.** The vestigial `hv.Exp`
  int wrapper, which no API ever consumed, is gone and `hv.Exponent` takes the
  name. A rational is no longer the only exponent there is, so a pair can no
  longer carry one: an `Exponent` may instead hold a float that no fraction
  names.

  MIGRATION. `num, den = x.exponent()` becomes `num, den =
  x.exponent().fractional()`. Equality compares the FORM, matching Go and Rust,
  with `compare()` for value order.

- **`HyperPhasor.power()` and `HyperPhasor.quantized_magnitudes()` are gone.**
  Neither had a caller outside its own tests. `quantize()` returns the band as a
  `PhasorBand`, which is what reading the quantized magnitudes was for.

- **`hv_pb2.Exponent` no longer carries `denominator_ls`; field 3 is reserved.**
  It spelled a power-of-two denominator as a shift to save one or two varint
  bytes, and nothing ever read it — both ports choose the shift kernel from the
  denominator's VALUE. Writers stopped emitting it earlier in this cycle and
  readers stopped honoring it, so a stored message that still carries one reads
  as the bare numerator, exactly as it did before the field was removed.

  `power(denominator_ls=...)` is UNAFFECTED: the keyword computes `2 ** ls` and
  never reached the field.

### New features

- **`power()` takes any exponent spelling: an int, a `(numerator, denominator)`
  pair, a float, or an `hv.Exponent`.** The class carries `times()`, `neg()`,
  `compare()`, `fractional()` and the `is_float()`, `is_rational()` and
  `is_fractional()` predicates, plus `is_unit()`, `is_zero()` and
  `is_negative()`; `float(e)` and `-e` work and it is hashable. Its float form
  (proto field `exp`, read only when numerator and denominator are both 0) holds
  the exponents no fraction names. The fraction stays PREFERRED, being exact,
  and a wrong spelling raises `ValueError` rather than panicking.

- **`Point.from_frame_coords_float(domain, pod, frame, coords, keep_frame=True)`
  builds a Point from float coordinates.** The fraction is taken wherever one
  fits, so `4.0` lands exactly where `Point(...)` puts it and `1.75` where
  `Point.fractional(...)` does — same coordinates, same wire. What stays a float
  has no recover path: `0.8` is 3602879701896397/2^52, which no `Exponent`
  names, so `recover_point_fractional` REJECTS that Point at every level rather
  than snapping it to a neighbouring grid point.

- **A new `kongming.vfa` module encodes real-valued vectors as Vector Function
  Architecture features.** This is Equation 2 of Hernández-Cano, Ni, Zou, Zakeri
  and Imani, "Hyperdimensional computing with holographic and adaptive encoder",
  Frontiers in Artificial Intelligence 7:1371988 (2024).

  `vfa.Encoder(model, bases, seed_high=7, seed_low=1)` composes one phase per
  segment from one basis hypervector per input feature; `encode(input)` returns
  the `PhasorBand` and `features(input)` the real feature map. Whatever angle
  distribution the bases carry IS the kernel it realizes. `vfa.Regressor.train(
  encoder, inputs, targets, lam)` fits a ridge head on top and `predict(input)`
  reads it back, and `vfa.real_part(band)` lifts an already-encoded band to its
  feature values.

### Deprecations

- **`alignment` is now `cosine_similarity`.** The function is exactly the cosine
  of two hypervectors read as phasors.

### Fixes

- **`stable_hash` on the wire now names the actual content, after the power is
  applied.**

- **`kongming_rs.api.v1.chunk_pb2` and `kongming_rs.api.v1.memory_pb2` import
  again.** The vendored modules reach their own dependencies by the canonical
  path — `from kongming.api.v1 import hv_pb2` — which the wheel never shipped, so
  both raised `ModuleNotFoundError: No module named 'kongming.api.v1'` in v11.0.0
  and in every earlier release.

### Notes

- **`lee_distance` documented a sum; it has always returned the per-segment
  mean.** Only the headline was wrong, in all three ports — no behaviour
  changed. The overlap bound and the fractional-power product law are the sum
  ones, which is where the confusion started.

## v11.0.0 (2026-11-12)

### Breaking changes

- **Every `Model` constant drops the width: `MODEL_64K_8BIT` → `MODEL_8BIT`,
  and so on through `MODEL_4G_16BIT` → `MODEL_16BIT`.** The segment size is the
  model's one free parameter; the binary width follows from it and means nothing
  to a `HyperPhaser`. Enum NUMBERS are unchanged, so the wire format and every
  persisted substrate load as before. See
  [Supported Models](https://yangzh.github.io/hv/concepts/hypervectors.html#supported-models).

- **`Phasers` is gone as a type, and `HINT_PHASERS` with it.
  `HyperPhaser.quantize()` returns a `SparseSegmented`.** Every hypervector
  already IS a vector of phasors — an offset per segment is an angle on the
  model's ring — so a separate class carried no content the others lack. Its
  whole surface is already on every subclass: `offsets()`, `offset(seg)`,
  `power()`, `bind()`, `release()`, and both metrics.

  WHAT CHANGES FOR A READER. `hamming()` and `lee_distance()` are both
  available on every vector and neither is privileged, where a `Phasers`
  refused `hamming` outright. Pick by what you are asking: Hamming counts
  segments that DISAGREE AT ALL, so two vectors one ring step apart in every
  segment score as maximally distant — which is correct for exact-match
  retrieval and useless for a near-miss. Lee sums how far around the ring each
  segment sits, so the same pair scores near zero. For an angle-space answer
  use `hv.alignment(x, y)`, the true cosine.

  The `PHASERS` wire hint is RESERVED, not reused. An old payload carrying it
  no longer loads; nothing in the library wrote one as a persisted form.

  `Phasers.random(...)` is gone with no replacement needed —
  `hv.Sparkle.random(d, so).core()` is the same vector, and any subclass
  serves.

- **`HyperPhaser` weights are plain signed floats.** `bundle_fractional` takes
  `weight float32` where `1.0` is one whole observation, replacing an unsigned
  numerator over `MassDenominator`. The integer form was inherited from
  `Learner`, where it is load-bearing; here it was converted to a float on the
  next line and used nowhere else.

  NEGATIVE WEIGHTS SUBTRACT, which is the point: `alignment()` reads the top
  atom's weight, bundling it back negated removes it, and the next `alignment()` finds the
  atom below — match-and-subtract decoding, in place, with no rounding. From
  zero, adding then subtracting the same weight returns to exactly zero.

  A non-finite weight is REFUSED. It would poison every segment it touched and
  nothing downstream could tell: `angle`, `magnitude_squared` and `align` would
  all read NaN forever. That guarantee came free with an integer numerator and
  now costs one check.

- **`HyperPhaser.age()` and `.blank()` are gone, and `.cardinality()` is now
  `.dimension()`.** Age counted calls and nothing read it; a blank accumulator
  simply IS zero in every segment, so `magnitude_squared() == 0` is the whole
  test — and unlike the old `age == 0` it answers honestly for an accumulator
  subtracted back to zero.

  `dimension()` is how many phasors there are, one per segment. It is neither
  `cardinality` (an ON-bit count, meaningless for a complex accumulator) nor
  `width` (the bit width of the space, a different number — a `Phasers` still
  reports 1048576 where its accumulator reports 1024).

- **`HyperPhaser.from_state_buffer` takes `mass`, not `age`.** Age counted
  calls; mass is the total weight bundled, and `coherence()` reads it. Pass
  `0.0` when unknown.

- **`hermitian_inner(x, y)` takes two `HyperPhaser`s**, not two hypervectors,
  and reads `sum_i z_i^x * conj(z_i^y)` — so it carries magnitude as well as
  phase. To read two CODES, bundle each into an accumulator at weight `1.0`
  first: one whole observation of a code IS that code's unit phasors, which is
  what the old form assumed. `<x, x>` is now `magnitude_squared()` exactly,
  rather than always `M`.

- **`HyperPhaser.bundle(observed, weight)` replaces `bundle_fractional`.** One
  method, with the weight always explicit — `bundle(v, 1.0)` where `bundle(v)`
  used to do. `Learner` and `LearnerPool` keep their own `bundle_fractional`,
  whose weights are integer numerators and a different thing.

- **`HyperPhaser.offset(seg)` is gone.** It rounded a phase to the ring, which
  is what `quantize()` does for every segment at once: use
  `ph.quantize().offset(seg)`.

- **The raw offset buffers are no longer API.** `offsets_buffer`,
  `from_offsets_buffer`, `codes_buffer`, `from_codes_buffer` and
  `offsets_dtype` (all v10.0.0) are underscored; reach for the numpy functions
  instead. The layout is an in-memory handoff with no version stamp, so nothing
  should persist or depend on it.

- **`HyperPhaser.export()` is now `HyperPhaser.quantize()`.** A plain rename,
  and the name is the point: it ROUNDS each phase to the model's ring and drops
  the magnitudes, so it is the lossy step back to storage rather than a
  faithful handoff. Measured loss: up to 50% of a ring step on the angles, and
  magnitudes have been absent from a `Phasers` since v9.0.0.

  This fixes a name that told the wrong story. `HyperBinary` is the STORAGE
  form and `HyperPhaser` the COMPUTE form; you quantize when the compute is
  done. For the lossless direction out, use `state_buffer()` /
  `export_to_np()`.

- **`HyperPhaser.match()` is now `HyperPhaser.alignment()`.** Two reasons.
  `match` was never a free choice — it is a Rust keyword, so Rust had to spell
  it `match_score` and Python recovered `match()` only through a PyO3
  attribute; `alignment` needs no workaround and one name serves all three
  languages. And it is a NOUN: the call does not perform an alignment, it
  returns the alignment value, which is also how the new free function
  `hv.alignment(x, y)` reads.

- **`SelectorExtra.weight` is now `SelectorExtra.overlap`, and `weight` is a
  signed float.** The integer overlap a near-neighbour scan scores keeps its
  meaning under the name that says it, while `weight` carries the signed,
  fractional weight a selector picked a chunk with. Proto field numbers are
  unchanged so the wire stays compatible, but `extra.weight` now reads a float
  where it read an int.

### New features

- **`np.asarray(accumulator)` just works** — `HyperPhaser` implements numpy's
  `__array__`, so it is the `complex64` array wherever numpy is, and
  `np.array([ph1, ph2])` is an `(n, M)` block. Hypervectors deliberately do
  not coerce: their array would be ring offsets, and a Euclidean metric over
  those is wrong silently. See
  [Exporting](https://yangzh.github.io/hv/api/hv/hyper_phaser.html#exporting).

- **`hv.bind(*operands)` and `hv.release(x, y)`** — the algebra as package-level
  functions. `bind` returns a `Knot` over any number of operands; `release`
  returns a `Dart` and is anti-commutative, `release(a, b) == inverse(release(b,
  a))`. Both accept any hypervector, so a quantized vector and a composite mix
  freely.

- **`hv.alignment(x, y)`** — the true cosine between two hypervectors read as
  phasors, `(1/M) * sum_i Re(chi(x_i) * conj(chi(y_i)))`. Every segment is a
  unit phasor, so both norms are exactly `sqrt(M)` and the `/M` IS the
  normalization: the result is cosine similarity with no approximation.
  `1 - alignment` is cosine distance (not a metric); `acos(alignment)/pi` is the
  angular distance, which is. Unlike overlap it gives partial credit for a
  near-miss offset.

- **`hv.phasor_table(model)`** — the ring's unit phasors as a numpy
  `complex64` array, so lifting offsets to phasors is `table[offsets]`, a
  gather, measured 10x faster than `exp(2j*pi*O/W)` per element and
  bit-identical. And **`real=True`** on `hyper_phaser_to_np` and
  `phasor_table` returns (N, 2) `float32` instead of `complex64`, for the torch
  layers that reject complex dtypes; `hyper_phaser_from_np` takes that shape
  back. See the SparseSegmented and HyperPhaser pages for both.

- **`HyperPhaser.mass()` and `.coherence()`** — the total weight bundled, and
  rho in [0, 1], the share of it that agrees. The magnitudes gave neither: N
  unrelated observations and sqrt(N) agreeing ones both read `|z_i| ~ sqrt(N)`.
  Three readings change meaning as a result — `alignment()` returns
  `mass * coherence`, so divide by `coherence()` for the observation count;
  `magnitude_squared()` is linear in the mass only for INCOHERENT content; and
  `quantized_magnitudes()` carries nothing once the observations agree. The
  docstrings now give the law, the regimes and the measurements.

- **`HyperPhaser.merge(other)`** — add another accumulator in, masses included:
  the state ONE accumulator would have reached over both streams, so shards
  trained apart combine. `bundle` cannot stand in — its operand is a
  hypervector, so `quantize()` flattens the per-segment evidence first.

- **`HyperPhaser.from_quantized(q)`**, was `from_vector` — lift a hypervector
  into a fresh accumulator at `mass() == 1`, one UNIT phasor per segment at the
  angle its offset encodes. The vector supplies the model, domain and pod.
  QUANTIZED names the OPERAND, as for `bind`'s quantized form, which is why the
  magnitudes `quantize()` dropped do not come back.

- **`SparseSegmented.from_offsets_buffer(model, domain, pod, buf)` and
  `from_codes_buffer(...)`** — the inverses of `offsets_buffer` /
  `codes_buffer`, closing the numpy round trip. 61x the old `from_offsets`
  list path and within 1.1x of the export. They take the `(domain, pod)` the
  buffer cannot carry. `bytes`, `bytearray` and `memoryview` all work, so
  `memoryview(arr).cast("B")` is the zero-copy numpy route.

  Only the LENGTH is enforced; an offset wider than the segment is masked into
  it, as every write path already does.

- **`HyperPhaser.proto_bytes()` / `HyperPhaser.from_proto_bytes(data)`** — the
  accumulator's supported serialization, LOSSLESS. Every phasor rides along, so
  training resumes from what comes back, where `quantize()` keeps angles only
  and cannot be resumed. The message is `HyperPhaserProto`, separate from
  `HyperBinaryProto` because an accumulator is not a hypervector and no hint
  would select it; `hv.to_message` / `from_message` route by type, so
  `hv.from_proto_bytes` still refuses these bytes.

  Domain and pod travel with it, so what comes back exports under the same
  address, and so does the mass, which `coherence()` needs. The phasor COUNT
  against the model's cardinality is the whole integrity check — any float pair is a legal phasor, a NaN or an infinity
  included, since both are reachable in memory and a format that could not
  carry a live state would be the worse trap. 12 bytes a segment, 1.5x the raw
  accumulator, and byte-identical between Go and Rust.

- **`hv.hyper_phaser_to_np(accumulator)` / `hyper_phaser_from_np(model,
  domain, pod, array)`** — the accumulator as a numpy `complex64` array and
  back, 447x the per-segment route. LOSSLESS, unlike `quantize()`, and not a
  serialization format: no version, no hint. The byte accessors beneath are
  plumbing, not API — underscored in Python, unexported in Go, hidden in
  Rust.

- **`hv.code_to_np(vector)` / `code_from_np(model, domain, pod, array)`, and
  `codes_to_np(vectors)` / `codes_from_np(...)`** — offsets as numpy arrays and
  back, single or batched. All four are package-level functions, matching
  `hyper_phaser_to_np`. `code_to_np` materializes a composite, so it takes any
  hypervector; `codes_to_np` hands back shape (n, M), one row per vector.

### Improvements

- **A wrong operand TYPE now raises `TypeError`, not `ValueError`.** Passing a
  non-hypervector where one is expected is a type error and reads as one under
  `except TypeError`. A hypervector with the wrong CONTENT still raises
  `ValueError`.

## v10.0.0 (2026-11-06)

### Breaking changes

- **A `Point` rides on an explicit ANCHOR: `domain` and `pod` now lead its
  constructor and all three `recover_point*` functions.** See [Point](https://yangzh.github.io/hv/api/hv/point.html).

- **Integer and fractional `Point` coordinates are now separate constructors,
  and both are strict about count.** `Point(domain, pod, frame, coords)` takes
  one INTEGER per axis and rejects a `(numerator, denominator)` pair; the new
  `Point.fractional(domain, pod, frame, numerators, denominator)` takes one
  shared denominator, which must be a positive power of two. See [Point](https://yangzh.github.io/hv/api/hv/point.html).

### New features

- **`HyperPhaser.match(observed)` returns the WEIGHT an observation was bundled
  at**, not a similarity — it gives partial credit per segment where overlap
  scores only exact agreement. `match_score` in Rust, where `match` is a
  keyword; see [HyperPhaser](https://yangzh.github.io/hv/api/hv/hyper_phaser.html).

- **`hermitian_inner(x, y)` reads a hypervector pair in CHARACTER space**,
  mapping each offset to `exp(2*pi*i*o/W)` on the unit circle and returning a
  complex inner product. `abs()` is the projection length and the real part
  over `M` is a true cosine, so unlike overlap it gives partial credit for
  near-miss offsets instead of scoring only exact agreement.

- **Bulk offset export, for numpy and PyTorch.**
  `SparseSegmented.offsets_buffer()` returns every offset as one
  little-endian buffer, and `codes_buffer(vectors)` does a whole batch in one
  call, row-major. `offsets_dtype(model)` (also a method) gives the matching
  numpy dtype — `"uint8"` at 8-bit, `"<u2"` above it. Read either with
  `numpy.frombuffer(buf, dtype=...)`, which is zero-copy because `bytes` is
  immutable.

  This replaces iterating `offsets()`, which built one Python `int` per segment
  and cost ~27x more. The buffer is a SNAPSHOT, not a view: exporting a mutable
  vector — a `Learner` above all — freezes its content at the call, and a later
  `bundle()` is invisible to an array already returned. Composites are accepted
  and materialized, so a `Point`'s coordinates or a `Learner`'s weights do not
  survive the trip. See
  [SparseSegmented](https://yangzh.github.io/hv/api/hv/sparse_segmented.html).

### Improvements

- **`recover_point`, `recover_point_noisy` and `recover_point_fractional` take
  any `HyperBinary` as `raw`**, not just a `SparseSegmented`, so a recovered
  position no longer has to be unwrapped to its core first.

### Notes

- A `Point`'s exponent is always `(1, 1)` and a payload carrying a non-unit one
  is now refused: `power()` scales the coordinates and leaves the anchor at 1,
  where a core exponent would raise the anchor too.

## v9.0.0 (2026-11-01)

### Breaking changes

- **A `Phasers` carries angles ONLY; the magnitude block is gone.** Removed
  `Phasers.has_magnitudes()` and `Phasers.magnitude(seg)`, along with
  `HyperPhaser.export_with_magnitudes()` — `export()` is now the only way
  across, and it writes one quantized angle per segment.

  The magnitudes were never the published vector's business. Every other
  subclass hashes its offsets alone, and a `Phasers` that sometimes carried a
  second block made the wire format conditional on how it had been built. The
  per-segment confidences stay on the accumulator, where
  `quantized_magnitudes()` hands you the same 4-bit block to keep beside the
  export yourself.

  All three raise `AttributeError` rather than failing quietly, and none of
  them appeared in the v8.0.0 release notes — they shipped in that wheel but
  were never documented.

- **`HyperPhaser.magnitude(seg)` is now `magnitude_at(seg)`.** A plain rename,
  which frees the shorter name and keeps the per-segment reading explicit
  beside the new whole-vector one.

### New features

- **`power(numerator, denominator=1)` on both phasor forms**, meaning
  different things on each because the two representations differ.

  On the accumulator it is the FULL complex power, `z**a = r**a * exp(i*a*t)`:
  the magnitude is raised alongside the phase. A materialized vector's `power`
  scales only offsets because every one of its segments is unit; an
  accumulator's are not, so stopping at the phase would be a different
  operation that merely coincides when `r == 1`. It is also why `power(-1)`
  here is the genuine `1/z` rather than a conjugation. Raising the magnitude
  reshapes the per-segment confidence — above 1 sharpens, below 1 flattens —
  so the result is no longer the accumulator of any weight vector, and the
  cosine estimate stops describing it.

  On the export it scales the phases, and it DEFERS: the exponent is recorded
  and applied at the next read, so a chain composes on the rational and
  truncates once. That is not cosmetic. Scaling step by step disagrees with
  the single equivalent power as soon as an intermediate WRAPS past `W`,
  because wrapping then scaling is not scaling then wrapping — `power(5, 4)`
  then `power(7, 3)` lands tens of ring steps away from `power(35, 12)` done
  eagerly. Contracting exponents agree either way; expanding ones are the
  regime fractional-power encoding actually uses.

  Two edges: a cancelled segment (`magnitude_at == 0`) stays zero rather than
  taking `0**a`, which a negative exponent would send to infinity; and `z**0`
  is 1, so `power(0)` gives the unit phasor in every live segment, not the
  all-zero vector.

- **`HyperPhaser.magnitude_squared()`** — the whole-vector reading,
  `sum_i |z_i|**2`. Squared on purpose, because that is the moment with an
  exact law: cross terms vanish for independent phases, so it estimates
  `M * ||w||_2**2` and is linear in the accumulated mass, where the norm
  itself carries a per-segment Rayleigh factor that the second moment does
  not. Exact values to check against — one unit observation gives `M`, and the
  same observation `n` times gives `n**2 * M`.

- **`HyperPhaser.quantized_magnitudes()`** — the per-segment confidences on a
  fixed 4-bit grid, two per byte, for a caller who wants them beside the
  export. They are normalized by the accumulator's own rms and the scale is
  omitted, since a global per-vector factor cancels in both Lee and cosine;
  what survives is the confidence ORDERING. Four bits is the knee, measured to
  match fp32 on both similarity and analogy.

## v8.0.0 (2026-10-30)

### Breaking changes

- **`hv.lee_distance(a, b)` returns the per-segment MEAN, where it returned the
  SUM before.** Divide the old value by `cardinality()` to get the new one.

  The readout no longer scales with the model: chance is `W/4` and the diameter
  `W/2` whatever `M` is, so two models can finally be compared. The old sum ran
  to `M*W/2`, which for the 4G/16-bit vector was 2^31 — one past `int32`, so it
  had to saturate rather than wrap, and that cliff is now gone entirely.

  THIS BREAKS SILENTLY. Nothing raises, and no signature changed; a threshold
  tuned against the old number simply means something else now. Multiply by
  `a.cardinality()` to recover the previous value. Concretely, shifting every
  offset by one used to read `M` and now reads `1`.

### New features

- **`hv.HyperPhaser` and `hv.Phasers` — bundling by PHASE rather than by
  label.** A `SparseSegmented` vector is already a list of phasors: the ON
  bit's offset within its segment is a discretized phase. A `HyperPhaser`
  takes that literally, superposing unit phasors and keeping the resulting
  angle, which is FHRR's bundle operator inside kongming's existing
  representation. `export()` materializes it to a `Phasers`, a `HyperBinary`
  under the new `HINT_PHASERS`, read with `lee()`.

  Comparing two of them estimates the cosine between the underlying weight
  vectors with standard error `~1/sqrt(M)` — it is a random projection, whose
  basis is the codebook you feed it. Which is why the readout is scale-free
  (re-presenting data changes only magnitude), flat in the number of distinct
  observations, and sharper at larger `M`.

  Against a `Learner` the trade is concrete: writes are deterministic and
  exactly order-independent, duplicates only rescale, and shares below `1/M`
  stay representable where a reservoir sample loses them. The cost is
  resumability — a phasor needs all `M` magnitudes, where a Learner resumes
  from its offsets plus one age scalar.

  `overlap()` and `hamming()` RAISE on a `Phasers`, deliberately: two phasors
  one ring step apart are maximally similar yet share no exact offset, so the
  label metric would return a plausible-looking wrong answer. That is also why
  it carries its own hint — the bytes are indistinguishable from any other
  hypervector's, so nothing but the type can warn you.

- **A `Point` can carry its coordinates without its frame.** Many Points
  usually share one frame, and a copy per record is waste, so
  `hv.Point(frame, coords, keep_frame=False)` keeps the coordinates and drops
  the frame. `is_ready()` reports whether the frame is held,
  `attach_frame(frame)` returns a new Point with it, and `detach_frame()` goes
  the other way. `rank()` answers either way.

  The frame argument stays required and validated even when it is not kept —
  it supplies the model, the axis count and the seed `attach_frame` later
  checks, so a mismatched frame is caught rather than silently decoding a
  different position. A non-ready Point's content reads as the IDENTITY rather
  than the position: it is for writing, not computing.

- **`LeeDistance` joins the `HyperBinary` interface** in Go and Rust,
  implemented from the raw offsets, so every type answers it rather than only
  the free function. `Point` and `Phasers` are what it is for; for a `Sparkle`
  or a composite the offsets are unrelated random draws and Hamming remains
  the honest measure.

## v7.1.0 (2026-10-27)

### Breaking changes

- **`Learner.mass()` is removed; `mass_fractional()` is now `mass_units()` and
  `mass_numerator()` is `total_mass_units()`.** Mass is measured in one unit —
  numerators over `mass_denominator(model)` — and the names now say so at both
  scopes: `mass_units(probe)` for one observation's share, `total_mass_units()`
  for the learner's whole. Divide by `mass_denominator(model)` when you want
  whole observations, ONCE, at the end of any summation.

  The removed `mass()` rounded per probe, which read as the primary accessor
  while being the lossy one — sub-observation holdings became 0, and summing
  several of them erased the lot. That is not hypothetical: it is the pool bug
  fixed just below. Every break here is a compile error or an AttributeError,
  not a silent change of units.

  The float version `mass()` was approximating is now the free function
  `hv.mass(learner, probe)` (Go `hv.Mass`, Rust `hv::learner::mass`), which
  returns whole observations: a 0.4-observation holding reads `0.398` rather
  than `0`. It is a unit conversion, not a rounding, so nothing is lost.
  Deliberately not a method — the old `learner.mass(probe)` still breaks loudly,
  and no call site can mistake the numerator for the observation.

- **`Learner.random(so)` is now `Learner.random(domain, so, initial=None)`, and
  `Seed128.random(so)` is removed.** The old constructor was random in neither
  useful sense: with no initial the content is the identity, so two "random"
  learners were byte-identical, and the random DOMAIN made them unaddressable.
  The caller now fixes the domain and supplies an initial value if it wants one.

  The library deliberately does not fill in the learner's own Sparkle: a
  learner's seed names it rather than describing what it holds, and
  auto-filling would leave every learner holding one observation it never saw,
  polluting `age`, mass, and so the conditional. Pass it explicitly when you
  want a learner distinguishable at birth.

  To reproduce the old RNG stream exactly, draw the domain first —
  `Learner.random(Domain.from_id(so.uint64()), so)` consumes the same two
  values in the same order.

- **`Learner.revitalize(age)` is replaced by `Learner.reduce_mass(units)`.**
  The old call set `mass = age * mass_denominator(model)`, which is the
  invariant from before age and mass were split — true only when every write
  was one whole observation. Under `bundle_fractional` it was false, so
  `revitalize(learner.age())`, asking only to keep the SAME age, silently
  rewrote the mass: measured 6.00 observations becoming 21.00.

  The operation was always about PLASTICITY, which lives in the mass: a write's
  mixing share is its weight over the running total, so lowering the total makes
  new input count for more. `reduce_mass` says that and leaves `age` alone.
  Reduction only — raising it would fabricate weight the learner never
  received — and it panics above the current mass, as it already did on a blank
  learner. No library code called `revitalize`, so nothing but direct callers
  breaks.

- **Wire field `LearnerPayload.mass_numerator` is renamed `mass_in_units`.**
  Field number 6 is unchanged, so BINARY payloads round-trip across the rename
  in both directions. What changes is anything that goes by field NAME: JSON and
  prototext encodings, and the YAML repr used by the Go/Rust fixtures. The Go
  and Rust struct fields follow (`massInUnits` / `mass_in_units`), and the
  generated accessor is now `GetMassInUnits()`.

- **`Learner.barycentric()` is gone — use `Learner.occupancy()`.** The alias
  shipped deprecated in v7.0.0 and delegated to `occupancy()`, so the
  replacement is a rename at the call site with no change in value or
  signature. `hv.frame_barycentric()` is a different function and is
  unaffected.

  The formal name stays in the prose, because the quantity *is* a barycentric
  coordinate (Eq. 28 of https://arxiv.org/pdf/2310.18316) — what moved is the
  method you call to read it.

### New features

- **`hv.Point(frame, coords)` — a position in a frame of basis hypervectors.**
  Given bases `b0..b[n-1]` and coordinates `c0..c[n-1]` the Point is
  `b0**c0 (x) ... (x) b[n-1]**c[n-1]`, so each axis contributes one power and
  bind composes them. `frame()`, `coords()` and `rank()` read it back; a short
  coordinate list pads with the origin, and the all-origin Point is the
  identity. Coordinates are an int or a `(numerator, denominator)` pair and
  always come back as pairs, in lowest terms.

  The coordinates are KEPT as exact rationals rather than folded into the
  vector, because bind is not additive on fractional powers: `K**u (x) K**v`
  agrees with `K**(u+v)` on only ~50% of segments (measured 512–545 of 1024),
  since flooring each factor separately loses what flooring the sum keeps. So
  arithmetic on an encoded value belongs on the rationals, with a single
  truncation at materialization — `Point.power()` scales the coordinates for
  exactly that reason. A frame must be readable: shared model, pairwise
  distinct, no identity basis.

- **Recovering coordinates from a bare `SparseSegmented`**, in three routines
  by regime. A materialized vector holds no coordinates — they were spent into
  its offsets — yet they are fully determined by it given the frame, and all
  three verify against EVERY segment, so a vector that is not a point on the
  frame raises rather than returning a best fit.

  `hv.recover_point(frame, raw)` is exact for INTEGER coordinates and not a
  search: an integer power never truncates, so each segment is one linear
  equation mod `cardinality(model)` and Gaussian elimination solves the system
  outright, with the surplus equations verifying. Exact through rank 20 on
  every model. Coordinates land in `[0, W)`, which is the whole answer — `c`
  and `c+W` scale every offset identically.

  `hv.recover_point_fractional(frame, raw, level)` handles a `1/2**level` grid,
  where the power truncates and the problem becomes a closest-vector one: LLL
  lattice reduction over `4*rank` segments places the answer, then a polish
  pass scores it against all segments. Reliability follows `rank/W`, so it
  tracks the MODEL rather than the level — every rank through 10 recovered at
  10-bit and above, while 8-bit holds to about rank 4. A higher `level` does
  not help; it buys code count, not resolution. `level + sparsity_bits(model)`
  is capped at 28, past which it refuses rather than overflowing.

  `hv.recover_point_noisy(frame, raw, max_bad)` returns `(Point, bad_count)`
  for a vector whose offsets are CORRUPTED. The exact solve cannot do this at
  all — coordinates live in a modular group with no notion of "close", so one
  wrong offset among those the elimination pivots on randomizes the answer
  rather than perturbing it. This repeats the same solve on random segment
  subsets and scores each candidate against all segments, keeping the best.
  Rank costs tolerance, as `(1-f)**rank` predicts: exact recovery held through
  ~60% corrupted segments at rank 3 and ~40% at rank 10. The returned count is
  a diagnostic — on success it is exactly the number of disagreeing segments —
  and a foreign vector still raises rather than passing as heavily corrupted.

  Worked examples: `examples/point/point_2d.py` and `point_3d.py`.

## v7.0.0 (2026-10-18)

### Licensing

- **The wheel is no longer MIT throughout.** The declared expression is now
  `MIT AND LicenseRef-Kongming-Engine-Proprietary`: the Python layer stays MIT,
  the compiled engine is proprietary (`LICENSE-ENGINE`). v6.0.0 declared
  `MIT AND (Apache-2.0 OR BSD-2-Clause)`, which described the dependency tree
  rather than the artifact. Automated license scanners will see the change.
- The wheel now ships `LICENSE`, `LICENSE-ENGINE` and `THIRD-PARTY-NOTICES.md`,
  the last carrying the real notice texts for every statically linked
  dependency. Declared as a PEP 639 license expression, so the metadata is a
  validated `License-Expression:` field rather than the deprecated free-text
  `License:`.

### Breaking changes

- **`Learner.barycentric()` is now `Learner.occupancy()`.** Same signature and
  same value. "Occupancy" is what the design note calls this — the share of the
  `M` segments a probe owns — and `mass()` is the same quantity un-normalized.
  `barycentric()` still works, delegating to `occupancy()`, but is deprecated
  and will be removed: the barycentric coordinate is what the share IS formally,
  which is precise and no help in reading the code.

- **`Learner.barycentric()` can now return a NEGATIVE value.** It no longer
  routes through `support()`, which clamps at 0, so it is an unbiased estimate
  of the probe's share of the accumulated weight. A probe below the chance
  baseline reads negative, which about 4% of never-observed probes do.

  The clamp was quietly biasing the estimate upward exactly where shares are
  smallest: a never-observed probe averaged `+.0004` instead of 0, against a
  resolution floor of `1/M == .0039`. Small per read, but it does not cancel
  when summed over a vocabulary, and averaging more reads no longer converged
  on the truth. `frame_barycentric()` never clamped, so the two agree now.

  If you need a non-negative share, clamp at the call site, or use `support()`
  for the "how strongly is this backed" reading — that one still clamps and is
  unchanged. `mass()` and `mass_fractional()` are also unchanged: they floor at
  0 themselves, since mass is unsigned.

- **`Learner.count()` is now `Learner.mass()`, and `LearnerPool.count()` is
  `LearnerPool.mass()`.** The name was wrong: it never counted writes, it
  reported the probe's accumulated WEIGHT divided by one observation's worth.
  Under fractional writes that distinction is load-bearing, so the new
  `Learner.mass_fractional()` returns the exact numerator — a quarter-observation
  holding reads `mass() == 0` but `mass_fractional() == cardinality // 4`.
  `hv.mass_denominator(model)` gives the units-per-observation those numerators
  are over.

  Two bugs went with the rename. Sub-observation holdings were unrepresentable
  rather than merely rounded, and the two internal storage modes disagreed —
  the list path truncated where the spilled path rounded, so the same holding
  read 0 before a spill and 1 after. `mass()` now rounds in both.

- **The template/replace operators are gone**: `hv.Replacement`,
  `hv.replace()`, `hv.replace_single()` and `hv.Parcel.template()`. They were
  thin spellings of `bind`/`release` that no library code used — `replace(tmpl,
  seed, reps)` is `bind(tmpl, bundle(seed, [release(new, old) for each rep]))`,
  `replace_single(tmpl, old, new)` is `bind(tmpl, release(new, old))`, and
  `Parcel.template(seed, *roles)` is `bundle(seed, [bind(r, r) for r in
  roles])`. Each is one line at the call site, so nothing is lost.

- **`hv.frame_coefficient()` is now `hv.frame_barycentric()`.** Same signature and
  same value; the name says what it returns. A frame member reads its own
  weight and a stranger reads ~0, so over a normalized frame the members'
  coordinates sum to 1 — a barycentric coordinate, not an opaque coefficient.

- **`Learner.weight()` is now `Learner.barycentric()`.** Same signature and same
  value; the name says what it returns. Each of the `M` segments is owned by one
  observation, so the normalized overlap is that observation's barycentric
  coordinate in the learner — a share, not an opaque weight. Not to be confused
  with `bundle_multiple`'s `weight` argument, which is unchanged.

- **`Set.unmasked()` and `Sequence.unmasked()` return a `Dart`**, not a
  `SparseSegmented`. The result is LAZY, so the bits are computed only when you
  ask: call `.core()` for the materialized form. Every HyperBinary read works
  unchanged on the returned value — `overlap()`, `core()`, `stable_hash()` —
  so only an explicit `isinstance(..., SparseSegmented)` needs updating.

- **`Learner.age()` counts bundle calls, not accumulated weight.** A
  `bundle_multiple(obs, 3)` now ages the learner by 1, not 3; the weight it
  carried lands in the new `Learner.mass_numerator()`. The two agree on the
  plain `bundle()` path, so the age is an exact occurrence count there — which
  is the point: it can serve as a frequency without a side table.
  `LearnerPool.load()` likewise counts writes absorbed. Reads that are shares
  or ratios — `barycentric()`, `mass()`, `support()`, `overlap()` — are
  unchanged, because the mixing share depends only on *relative* weights.
  Payloads written before this read back unchanged — a pre-split learner is
  recognised and its weights rescaled, by a missing mass in buffer mode and by
  the weights summing to the age in list mode — but the stored learner bytes
  change, so trained substrates must be regenerated. The mass is serialized in
  buffer mode only; in list mode it is exactly the sum of the stored weights,
  so it is recomputed on load rather than written twice.

### New features

- **Fractional bundle weights**: `Learner.bundle_fractional(obs,
  weight_numerator)` and `LearnerPool.bundle_fractional(data, addr,
  weight_numerator)`. Weights are numerators over `hv.cardinality(model)`, so
  one whole observation is `cardinality` units and a weight of 1/n is
  `cardinality // n` — anything down to a single unit is expressible. This is
  what makes per-observation weighting possible without an integer floor: an
  IDF-style `1/count` write now actually moves the learner by 1/count instead
  of rounding to zero or one. `bundle()` and `bundle_multiple()` are unchanged
  and still take whole observations.

- **`Learner.mass_numerator()`** reports the accumulated weight in those same
  units. This is the quantity that drives the mixing share, where `age()` does
  not, and it accumulates in 64 bits — so it no longer saturates at the `u32`
  roof that used to cap a heavily-trained learner.

- **`LearnerPool` takes an optional RNG backend**:
  `LearnerPool(model, member_domain, total, *, rng_hint=hv.RNG_*)`. Keyword-only
  and defaulting to the process default, so existing calls are unaffected. The
  member roster replays from it, so a pool stored under one backend must be
  reloaded under the same one.

- **`hv.lee_distance(x, y)`** — the sum over segments of the *circular* offset
  difference, `min(d, q - d)` for segment size `q`. Where `hamming` asks only
  whether two segments disagree, Lee asks how far apart their offsets sit on the
  ring of `q` positions, so it is the right metric only where offsets carry an
  ORDINAL meaning (fractional-power encoding). For the seeded random codes a
  `Sparkle` produces, two offsets are unrelated draws and `hamming` stays the
  honest measure. Materializes both operands; identity reads as all-zero.

- **`.hint()` is back on every hypervector type**, reporting the `hv.HINT_*`
  constant the value *serializes* as — which is also the type a proto round-trip
  restores, so an identity reads `HINT_SPARSE_SEGMENTED` whatever carries it.
  Not the construction-time type tag of the same name removed in v4.10.0: that
  one answered "what did you build", this one answers "what goes on the wire,
  and what comes back".

### Fixes

- **`repr()` now shows the packed `env` word with its decoded fields** instead
  of a `hint:` / `model:` pair: `env: 4131 # v1 SPARKLE MODEL_1M_10BIT
  PHILOX_4X64`. The old form rendered two of the four fields env carries and
  silently dropped the other two — the format version and the RNG backend —
  which is the one thing you most need when a seed-derived vector reloads under
  a different backend. The `env:` lines now match Go's dump byte for byte, and
  nested members (a composite's parts, a learner's `deferred_data`) annotate
  too. Debug output only; nothing on the wire changed.

- **`hv.overlap()` / `hv.hamming()` now dispatch on their first operand.** Given
  a `Learner` still in list mode as `x`, both compared materialized content,
  skipping the estimate `Learner.overlap` answers from its stored entries — so
  they disagreed with Go, which delegates to `x.Overlap(y)`. Values move for
  list-mode learners only (measured 13 → 17, 29 → 33, 70 → 65 on a 7-item
  learner); pass `.core()` explicitly for the old buffer-compare behaviour.

- **A seed-derived vector now reloads under the backend that produced it.**
  Sparkle, Cyclone, Set, Sequence, Octopus and Parcel record their RNG backend
  on the wire; previously a reader re-derived their content using *its own*
  default, which silently produced different offsets for the same seed whenever
  the two disagreed (via `KONGMING_RNG`). Payloads written before this read
  back exactly as they did, and older readers ignore the new field, so the
  change is compatible in both directions — but stored payloads grow 2 bytes
  per RNG-fed vector. Vectors whose content is explicit or RNG-free
  (`SparseSegmented`, `Knot`, `Dart`) record nothing; `Learner` keeps the hint
  in its own payload beside the RNG state.
- `Learner` equality no longer reports two learners as equal when they hold the
  same observations under different RNG backends — their bundled content
  genuinely differs.

- **A learner no longer freezes once trained past age `2·cardinality`.** The
  per-observation segment share was rounded with `round()`, which floors to ZERO
  past that point — so every further unit `bundle()` was a silent no-op while
  `age()` kept counting. The wall sat at 512 observations at 8-bit and 2048 at
  10-bit. Measured past it, 5000 unit observations of a fresh vector moved its
  overlap 2 → 3 (chance is 1), where the same mass delivered as a single
  `bundle_multiple(fresh, 5000)` reached 232. That truncated the `1/t` schedule
  to a dead stop, so the learner settled at a biased point instead of
  converging. The share now floors and adds one more with probability equal to
  the leftover fraction — unbiased at every age, and integer-only so Go and Rust
  draw alike. Applies to the spilled-learner replay path too.

### Build / deps

- fjall 3.1.12 (lsm-tree 3.1.10), the `Embedded` storage engine.

## v6.0.0 (2026-10-07)

### Breaking changes

- **`LearnerPool.bundle()` requires an address.**

### New features

- **`count()` on `Learner` and `LearnerPool`** reports the raw bundled count of
  a probe — the integer number of times it was written.

### Performance

- Pool writes allocate less. Bundling now shares an immutable operand instead of
  defensively deep-copying it, removing one `Dart` clone per deferred write
  (672 B / 7 allocations down to 48 B / 1). Measured 19% fewer bytes and 17%
  fewer allocations per write on the open-pool path. Write latency is unchanged
  — it is dominated by the circle scan, not the copy.
