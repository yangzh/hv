# Installation

## PyPI

```bash
pip install kongming-rs-hv
```

## Supported Platforms

| Platform | Architectures | Python Versions |
|----------|--------------|-----------------|
| Linux | x86_64 | 3.11–3.14 |
| macOS | Apple Silicon & Intel | 3.11–3.14 |
| Windows | x86_64 | 3.11–3.14 |

## Verifying Installation

```python
import kongming
print(kongming.__version__)  # e.g. "5.0.0", as of Aug. 2026. Yours should be newer.

from kongming import hv
print(hv.MODEL_8BIT)  # should print 1
```

## Import Paths

The package exposes two main modules:

```python
from kongming import hv       # hypervector operations
from kongming import memory   # storage and selectors
```

Model constants are available directly on `hv`:

```python
hv.MODEL_8BIT      # 1
hv.MODEL_10BIT      # 2
hv.MODEL_12BIT     # 3
hv.MODEL_14BIT    # 4
hv.MODEL_16BIT      # 5
```

## Editor Support and Type Checking

The package ships type stubs (`.pyi`) for `hv`, `memory`, `regression` and
`proto_label`, so an editor knows every class, method and argument without
running your code. You get completion, signature help, and the docstrings on
hover.

A type checker goes further and flags a mismatch while you type: a float where a
domain belongs, swapped arguments, a misspelled method.

```python
from kongming import hv

band = hv.PhasorBand.from_offsets(hv.MODEL_10BIT, [0] * 1024)
band.offest(0)                                  # error: did you mean "offset"?
hv.Sparkle.from_word(hv.MODEL_10BIT, 3.5, "a")  # error: a domain is a Domain, str, int, or (DomainPrefix, str)
msg = hv.to_message(band)                       # typed as HyperBinaryProto
```

These are warnings in the editor, not errors at run time. The bindings still
check every argument when the call runs, exactly as before.

**VS Code (Pylance).** Completion and hover docs work out of the box. The type
errors need checking turned on: set `python.analysis.typeCheckingMode` to
`"standard"`, either in your settings or in a `pyrightconfig.json` at the project
root:

```json
{ "typeCheckingMode": "standard" }
```

**PyCharm** checks types by default.

**From the command line**, run `mypy` or `pyright` over your code. For mypy,
`pip install types-protobuf` as well, so the protobuf messages that `to_message`
returns are typed too.

A few values can be any hypervector kind, and which one depends on your data,
not on the call. These type as `Any`:

- `Chunk.code`
- `hv.from_proto_bytes`
- a composite's members

Use the kind you know without an `isinstance` check:

```python
learner = storage.get("fruits", "fruit_learner").code   # Any: you know it's a Learner
learner.bundle(apple)
```

## Docker

If you'd rather not install anything on your host, you can run `kongming-rs-hv`
inside a container. This works on any system with Docker — no Python, no
virtualenv, no wheel compatibility to worry about.

### One-liner: throwaway Python REPL

Drop straight into a Python shell with the package preinstalled:

```bash
docker run --rm -it python:3.12-slim sh -c "\
    pip install --quiet --root-user-action=ignore \
        --disable-pip-version-check kongming-rs-hv && python"
```

`--rm` removes the container on exit. Nothing is persisted. Re-running reinstalls
from PyPI, which takes a few seconds. The `--root-user-action=ignore` and
`--disable-pip-version-check` flags silence pip's root-user and upgrade notices,
which are harmless inside a throwaway container.

### Reusable image

For repeat use, build a small image once:

```dockerfile
# Dockerfile
FROM python:3.12-slim
RUN pip install --no-cache-dir --disable-pip-version-check kongming-rs-hv
CMD ["python"]
```

```bash
docker build -t kongming-hv .
docker run --rm -it kongming-hv
```

To run a script from the host instead of an interactive REPL, mount the current
directory:

```bash
docker run --rm -v "$PWD":/work -w /work kongming-hv python my_script.py
```

### JupyterLab in a container

For interactive exploration with notebooks:

```dockerfile
# Dockerfile.jupyter
FROM python:3.12-slim
RUN pip install --no-cache-dir --disable-pip-version-check \
    kongming-rs-hv jupyterlab
WORKDIR /notebooks
EXPOSE 8888
CMD ["jupyter", "lab", "--ip=0.0.0.0", "--no-browser", \
     "--ServerApp.token=''", "--ServerApp.password=''"]
```

```bash
docker build -f Dockerfile.jupyter -t kongming-hv-jupyter .
docker run --rm -p 8888:8888 -v "$PWD":/notebooks kongming-hv-jupyter
```

Open <http://localhost:8888> in your browser. Notebooks saved under `/notebooks`
are persisted to the mounted host directory.

> The disabled token/password above is fine for local use. Do not expose this
> container on a public network without adding authentication.
