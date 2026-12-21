# Functions and tests

## Learning objective

Separate model prediction from evaluation and write small tests.

## Lecture notes

Pure functions return a result determined by their arguments. This lets two classifiers share the same evaluation logic. Test ordinary inputs, boundary cases and invalid arguments separately.

## Python example

```python
def predict(x, cutoff):
    return int(x >= cutoff)
assert predict(3, 3) == 1
assert predict(2, 3) == 0
```

## Practice

Write an accuracy function for labeled pairs. Decide what to do with an empty list and test that decision.

## Exit question

Which result from this exercise would change if the input changed? Give one concrete example and explain why.
