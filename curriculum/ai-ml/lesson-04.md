# Conditions and loops

## Learning objective

Implement a decision boundary and test both sides of it.

## Lecture notes

A classifier returns a decision for each input. A boundary must specify what happens at equality. A loop applies one rule consistently. Inspect individual predictions before aggregating them.

## Python example

```python
for value in [2, 3, 4]:
    prediction = int(value >= 3)
    print(value, prediction)
```

## Practice

Change >= to > and identify the one input that changes. Build a test that catches that difference.

## Exit question

Which result from this exercise would change if the input changed? Give one concrete example and explain why.
