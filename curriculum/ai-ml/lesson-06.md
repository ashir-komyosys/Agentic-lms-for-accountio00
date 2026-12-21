# Collections and class balance

## Learning objective

Summarize label frequencies and compare a majority baseline.

## Lecture notes

A dictionary maps each label to a count. If 9 of 10 examples belong to one class, a constant prediction can achieve 90 percent accuracy while missing every minority example. Always compare a learned model to a simple baseline.

## Python example

```python
from collections import Counter
counts = Counter([0, 0, 0, 0, 1])
print(counts, max(counts.values()) / sum(counts.values()))
```

## Practice

Add four positive labels. Recompute the majority prediction and discuss which mistakes matter for a spam filter.

## Exit question

Which result from this exercise would change if the input changed? Give one concrete example and explain why.
