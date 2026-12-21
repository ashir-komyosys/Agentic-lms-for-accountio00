# What can a model learn?

## Learning objective

Distinguish a written rule from a learned decision. Identify inputs, targets and unseen examples.

## Lecture notes

A feature is an observation available at prediction time. A label is the outcome we want to predict. In a spam filter, word counts are features and a human decision is the label. A rule fixes its cutoff in advance. A learner chooses it from training examples. Keep test messages out of that choice. A tiny test set illustrates the procedure but cannot establish reliability.

## Python example

```python
train = [(1, 0), (2, 0), (4, 1), (6, 1)]
def mistakes(t):
    return sum(int(x >= t) != y for x, y in train)
cutoff = min(range(1, 8), key=mistakes)
print(cutoff, mistakes(cutoff))
```

## Practice

Predict the printed result before running the example. Compare cutoffs 3 and 4 on an unseen example with x = 3 and label 0. Explain why a tie on training data can hide a difference.

## Exit question

Which result from this exercise would change if the input changed? Give one concrete example and explain why.
