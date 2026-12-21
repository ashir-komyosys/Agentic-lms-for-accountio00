# A reproducible Python workspace

## Learning objective

Create a small script, run it twice and explain how to reproduce its output.

## Lecture notes

Install a supported Python 3 interpreter in your lab environment. Create a folder for the course and save the code as environment.py. Run python environment.py from that folder. Record the interpreter version, input and output together. Virtual environments isolate project packages. This module uses only the standard library.

## Python example

```python
import sys
from pathlib import Path
print(sys.version.split()[0])
print(Path.cwd().name)
print(sum([1, 2, 3]))
```

## Practice

Run the script from another directory. Identify what changed and what stayed the same. Create a README with the smallest reproducible set of steps.

## Exit question

Which result from this exercise would change if the input changed? Give one concrete example and explain why.
